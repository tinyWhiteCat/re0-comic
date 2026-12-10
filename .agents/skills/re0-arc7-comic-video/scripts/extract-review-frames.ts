import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
const exec = promisify(execFile);
const maxBuffer = 64 * 1024 * 1024;
type FrameRequest = { frame: number; purpose: string };
function parseFrameRequests(raw: unknown): FrameRequest[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const items = (raw as { frames?: unknown }).frames;
  if (!Array.isArray(items) || items.length === 0) return [];
  const parsed: FrameRequest[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const { frame, purpose } = item as { frame?: unknown; purpose?: unknown };
    if (typeof frame !== 'number' || !Number.isInteger(frame) || frame < 0) return [];
    if (typeof purpose !== 'string' || !purpose.trim()) return [];
    parsed.push({ frame, purpose: purpose.trim() });
  }
  return parsed;
}
const usage = `用法
  npx tsx .agents/skills/re0-arc7-comic-video/scripts/extract-review-frames.ts 成片.mp4 帧请求.json 新输出目录

帧请求格式为 {"frames":[{"frame":0,"purpose":"片头首帧"}]}。frame 是从 0 开始的显示帧号。
同一帧的不同用途会合并。输入视频的每一显示帧都须有唯一源 PTS。
生成编号 PNG、manifest.json 和 decoder.log。manifest 记录输入哈希、源 PTS 和输出哈希。`;

async function sha256(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function fraction(timeBase: string): [bigint, bigint] {
  const units = /^(\d+)\/(\d+)$/.exec(timeBase);
  if (!units || BigInt(units[1]) <= 0n || BigInt(units[2]) <= 0n) {
    throw Error(`无效的视频时间基 ${timeBase}。`);
  }
  return [BigInt(units[1]), BigInt(units[2])];
}

async function readSourceTimestamps(video: string) {
  const { stdout } = await exec('ffprobe', [
    '-v', 'error', '-select_streams', 'V:0', '-show_packets', '-show_streams',
    '-show_entries', 'packet=pts,flags:stream=index,time_base', '-of', 'json', video,
  ], { maxBuffer });
  const probe = JSON.parse(stdout) as {
    streams?: { index: number; time_base: string }[];
    packets?: { pts?: number; flags?: string }[];
  };
  const stream = probe.streams?.[0];
  if (!stream) throw Error('FFprobe 未找到视频流。');
  const sourcePts = (probe.packets ?? []).filter(packet => !packet.flags?.includes('D')).map(({ pts }) => {
    if (pts === undefined || !Number.isSafeInteger(pts)) throw Error('视频包缺少可精确读取的源 PTS。');
    return pts;
  }).sort((a, b) => a - b);
  if (!sourcePts.length || sourcePts.some((pts, index) => index > 0 && pts === sourcePts[index - 1])) {
    throw Error('无法从 FFprobe 取得唯一的显示帧 PTS。');
  }
  return { stream, sourcePts, timeBase: fraction(stream.time_base) };
}

function selectExpression(frames: readonly number[], start = 0, end = frames.length): string {
  if (end - start === 1) return `eq(n,${frames[start]})`;
  const middle = Math.floor((start + end) / 2);
  return `if(lte(n,${frames[middle - 1]}),${selectExpression(frames, start, middle)},${selectExpression(frames, middle, end)})`;
}

/**
 * Extract PNGs in presentation order, checking the decoder's actual PTS
 * against the demuxed timestamps before publishing any output.
 */
export async function extractReviewFrames(input: string, requestFile: string, outputDirectory: string) {
  const video = path.resolve(input);
  const requests = path.resolve(requestFile);
  const output = path.resolve(outputDirectory);
  if (!(await stat(video)).isFile()) throw Error('请提供本地成片文件。');
  const existing = await lstat(output).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (existing) throw Error('输出路径已存在，请指定新目录。');
  const requestBytes = await readFile(requests);
  const parsedFrames = parseFrameRequests(JSON.parse(requestBytes.toString('utf8')));
  if (!parsedFrames.length) throw Error('帧请求须包含非空 frames 数组，每项都要有零起整数 frame 和用途 purpose。');
  const groups = new Map<number, Set<string>>();
  for (const { frame, purpose } of parsedFrames) {
    const purposes = groups.get(frame) ?? new Set<string>();
    purposes.add(purpose);
    groups.set(frame, purposes);
  }
  const requested = Array.from(groups.keys()).sort((a, b) => a - b);
  const [sourceHash, { stream, sourcePts, timeBase }] = await Promise.all([
    sha256(video), readSourceTimestamps(video),
  ]);
  if (requested.at(-1)! >= sourcePts.length) {
    throw Error(`请求帧 ${requested.at(-1)} 越界，视频帧号范围是 0 至 ${sourcePts.length - 1}。`);
  }

  // Check the tail even when it has no requested use. If one more frame
  // exists, the additional selection will expose a demux/decode count mismatch.
  const checked = Array.from(new Set([...requested, sourcePts.length - 1])).sort((a, b) => a - b);
  const expression = selectExpression([...checked, sourcePts.length]);
  const digits = Math.max(6, String(sourcePts.length - 1).length);
  await mkdir(path.dirname(output), { recursive: true });
  const staged = await mkdtemp(path.join(path.dirname(output), '.review-frames-'));
  let reserved = false;
  try {
    const filter = path.join(staged, 'select.filter');
    await writeFile(filter, `select='${expression}',showinfo=checksum=0\n`);
    const { stderr } = await exec('ffmpeg', [
      '-hide_banner', '-nostats', '-v', 'info', '-xerror', '-nostdin', '-copyts',
      '-threads', '4', '-i', video, '-map', `0:${stream.index}`,
      '-filter_script:v', filter, '-an', '-fps_mode', 'passthrough', '-c:v', 'png', '-threads', '2',
      '-start_number', '1', path.join(staged, 'sample-%d.png'),
    ], { maxBuffer });
    const timeBases = Array.from(stderr.matchAll(/config in time_base: (\d+\/\d+)/g));
    const timestamps = Array.from(stderr.matchAll(/\bn:\s*(\d+)\s+pts:\s*(-?\d+)\s+pts_time:/g));
    const imageCount = (await readdir(staged)).filter(name => /^sample-\d+\.png$/.test(name)).length;
    if (timeBases.length !== 1 || timestamps.length !== checked.length || imageCount !== checked.length) {
      throw Error(`抽帧验证失败。预期核对 ${checked.length} 帧，FFmpeg 输出 ${timestamps.length} 条 PTS 和 ${imageCount} 张图。`);
    }
    const decoderTimeBase = timeBases[0][1];
    const [decodedNumerator, decodedDenominator] = fraction(decoderTimeBase);
    const [sourceNumerator, sourceDenominator] = timeBase;
    const frames = [];
    for (const [index, frame] of checked.entries()) {
      const [, decodedIndex, pts] = timestamps[index];
      const expected = sourcePts[frame];
      if (Number(decodedIndex) !== index ||
          BigInt(pts) * decodedNumerator * sourceDenominator !== BigInt(expected) * sourceNumerator * decodedDenominator) {
        throw Error(`第 ${frame} 帧的解码 PTS ${pts} × ${decoderTimeBase} 与源 PTS ${expected} × ${stream.time_base} 不符。`);
      }
      const sampledImage = path.join(staged, `sample-${index + 1}.png`);
      const purposes = groups.get(frame);
      if (!purposes) {
        await rm(sampledImage);
        continue;
      }
      const file = `frame-${String(frame).padStart(digits, '0')}.png`;
      const target = path.join(staged, file);
      await rename(sampledImage, target);
      frames.push({ frame, pts: expected, purposes: Array.from(purposes), file, sha256: await sha256(target) });
    }
    if (await sha256(video) !== sourceHash || !(await readFile(requests)).equals(requestBytes)) {
      throw Error('成片或帧请求在抽取期间发生变化。');
    }
    const manifest = {
      source: { file: video, sha256: sourceHash, streamIndex: stream.index, timeBase: stream.time_base, frameCount: sourcePts.length },
      requests: { file: requests, sha256: createHash('sha256').update(requestBytes).digest('hex') },
      decoder: { passes: 1, timeBase: decoderTimeBase, verifiedFrameCount: checked.length, log: 'decoder.log' },
      frames,
    };
    await writeFile(path.join(staged, 'decoder.log'), stderr);
    await writeFile(path.join(staged, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    await rm(filter);
    await mkdir(output);
    reserved = true;
    await rename(staged, output);
    return manifest;
  } catch (error) {
    // Remove temporary data. The destination is removable only if this run
    // reserved it and it is still empty.
    if (reserved) await rmdir(output).catch(() => undefined);
    await rm(staged, { recursive: true, force: true });
    throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length !== 3 || args.includes('--help')) {
    console.log(usage);
    if (!args.includes('--help')) process.exitCode = 1;
  } else {
    extractReviewFrames(args[0], args[1], args[2]).then(manifest => {
      console.log(`已核对并提取 ${manifest.frames.length} 帧，清单位于 ${path.resolve(args[2], 'manifest.json')}。`);
    }).catch((error: Error & { stderr?: string }) => {
      console.error(error.stderr?.trim().split('\n').slice(-6).join('\n') || error.message);
      process.exitCode = 1;
    });
  }
}
