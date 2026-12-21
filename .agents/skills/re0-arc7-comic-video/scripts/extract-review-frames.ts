import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { PNG } from 'pngjs';
import { z } from 'zod';
const exec = promisify(execFile);
const maxBuffer = 64 * 1024 * 1024;
const index = z.int().nonnegative();
const purpose = z.string().trim().min(1);
const cropPoint = z.tuple([index, index, index]);
const cropContext = z.strictObject({ before: cropPoint, after: cropPoint });
const rangeRequest = z.strictObject({
  startFrame: index, endFrame: index, purpose,
  crop: z.strictObject({
    width: z.int().positive(), height: z.int().positive(),
    points: z.array(cropPoint).min(1),
    context: cropContext.optional(),
    deltaThreshold: index.max(254).optional(),
    cadence: z.boolean().optional(),
  }).optional(),
});
// Older point reports may carry shot IDs and other metadata. Never silently
// discard a second selector or a crop that would require a range.
const absent = z.never().optional();
const pointRequest = z.object({ purpose, startFrame: absent, endFrame: absent, crop: absent, deltaThreshold: absent, cadence: absent });
const hashValue = z.string().regex(/^[a-f0-9]{64}$/i);
const expectedVideo = z.strictObject({
  fps: z.number().positive(), totalFrames: z.int().positive(), sha256: hashValue.optional(),
});
const frameRequests = z.object({ expectedVideo: expectedVideo.optional(), frames: z.array(z.union([
  pointRequest.extend({ frame: index, timeMs: absent }),
  pointRequest.extend({ timeMs: index, frame: absent }),
  rangeRequest,
])).min(1) });

type PixelChange = { fromFrame: number; toFrame: number; changedPixels: number };
type FrameChange = { fromFrame: number; toFrame: number; mae: number };
type ReviewRange = {
  startFrame: number; endFrame: number; purpose: string; directory?: string; pointSamples: number;
  context?: z.infer<typeof cropContext>;
  delta?: { threshold: number; pairs: PixelChange[]; peak: PixelChange };
  cadence?: ReturnType<typeof screenCadence>;
};
type Crop = {
  directory: string; x: number; y: number; width: number; height: number;
  compare?: (frame: number, data: Buffer) => void;
};

// Compare the two phases of a moving shot. This screens for repeated holds,
// not camera speed. One large change at a cut is insufficient evidence.
export function screenCadence(pairs: readonly FrameChange[], pts: readonly number[]) {
  if (pairs.length < 8) throw Error('隔帧筛查至少需要八对相邻帧。');
  function median(parity: number) {
    const sorted = pairs.filter(p => p.fromFrame % 2 === parity).map(p => p.mae).sort((a, b) => a - b);
    const m = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
  }
  const evenMedianMae = median(0), oddMedianMae = median(1);
  const lowParity = evenMedianMae <= oddMedianMae ? 0 : 1;
  const groups = Math.floor(pairs.length / 2);
  const noiseFloor = 0.5; // RGB levels. Ignore tiny codec fluctuations in flat areas.
  let alternatingGroups = 0, minStep = Infinity, maxStep = 0;
  for (const [i, pair] of pairs.entries()) {
    const step = pts[pair.toFrame] - pts[pair.fromFrame];
    if (pair.fromFrame !== pairs[0].fromFrame + i || pair.toFrame !== pair.fromFrame + 1 ||
        !Number.isSafeInteger(step) || step <= 0 || !Number.isFinite(pair.mae) || pair.mae < 0 || pair.mae > 255) {
      throw Error('隔帧筛查须提供连续帧对、有效源 PTS 和 0–255 的 RGB 平均绝对差。');
    }
    minStep = Math.min(minStep, step);
    maxStep = Math.max(maxStep, step);
    if (i % 2 === 0) continue;
    const [low, high] = pair.fromFrame % 2 === lowParity ? [pair, pairs[i - 1]] : [pairs[i - 1], pair];
    // Held camera poses can still differ because of grain or compression.
    if (high.mae >= noiseFloor && low.mae * 2 <= high.mae) alternatingGroups++;
  }
  // Allow up to one tick of rounding (e.g. 41/42 ms at 24 fps) but not a doubled interval.
  const status = maxStep - minStep > Math.min(1, minStep * 0.1) ? 'irregular-pts'
    : Math.max(evenMedianMae, oddMedianMae) < noiseFloor ? 'low-change'
    : alternatingGroups >= groups * 0.75 ? 'alternating' : 'no-pattern';
  return { status, evenMedianMae, oddMedianMae, groups, alternatingGroups, pairs };
}

// Both measurements share one previous crop per active fixed window.
function compareAdjacent(range: ReviewRange, threshold: number | undefined, cadence: boolean, pts: number[]) {
  let previous: Buffer | undefined;
  const changes: FrameChange[] = [];
  return (frame: number, data: Buffer) => {
    if (previous) {
      let changedPixels = 0, absoluteDifference = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = Math.abs(data[i] - previous[i]), g = Math.abs(data[i + 1] - previous[i + 1]);
        const b = Math.abs(data[i + 2] - previous[i + 2]);
        if (threshold !== undefined && Math.max(r, g, b) > threshold) changedPixels++;
        if (cadence) absoluteDifference += r + g + b;
      }
      if (threshold !== undefined) {
        const pair = { fromFrame: frame - 1, toFrame: frame, changedPixels };
        if (!range.delta) range.delta = { threshold, pairs: [], peak: pair };
        range.delta.pairs.push(pair);
        if (changedPixels > range.delta.peak.changedPixels) range.delta.peak = pair;
      }
      if (cadence) {
        changes.push({ fromFrame: frame - 1, toFrame: frame, mae: absoluteDifference / (data.length / 4 * 3) });
        if (frame + 1 === range.endFrame) range.cadence = screenCadence(changes, pts);
      }
    }
    previous = frame + 1 < range.endFrame ? data : undefined;
  };
}

// One point is a fixed window. Interpolate only its position, never the pixels.
function planCrops({ startFrame, endFrame, crop }: z.infer<typeof rangeRequest>, range: ReviewRange,
  crops: Map<number, Crop[]>, pts: number[]) {
  const { directory } = range;
  if (!crop || !directory) return;
  const { points, width, height, deltaThreshold, context, cadence = false } = crop;
  if (deltaThreshold !== undefined && (points.length !== 1 || endFrame - startFrame < 2)) {
    throw Error(`${directory} 的 deltaThreshold 仅适用于至少两帧的单点固定裁框。`);
  }
  if (cadence && (points.length !== 1 || endFrame - startFrame < 9)) {
    throw Error(`${directory} 的 cadence 需要至少九帧的单点固定裁框。`);
  }
  const compare = cadence || deltaThreshold !== undefined ? compareAdjacent(range, deltaThreshold, cadence, pts) : undefined;
  if (points[0][0] !== startFrame || (points.length > 1 && points.at(-1)![0] !== endFrame - 1) ||
      points.some(([frame], i) => i > 0 && frame <= points[i - 1][0])) {
    throw Error(`${directory} 的裁框须从区间首帧开始。移动裁框的帧号须严格递增，止于区间最后一帧。`);
  }
  const queue = ([frame, x, y]: z.infer<typeof cropPoint>, compare?: Crop['compare']) => {
    const list = crops.get(frame) ?? [];
    list.push({ directory, x, y, width, height, compare });
    crops.set(frame, list);
  };
  // The resting poses can be seconds away. Neither interpolate across the
  // gaps nor include those non-adjacent crops in the motion comparison.
  if (context) {
    if (context.before[0] >= startFrame || context.after[0] < endFrame) {
      throw Error(`${directory} 的 crop.context 须在连续区间两侧取帧，before 帧 < startFrame，after 帧 ≥ endFrame。`);
    }
    range.context = context;
    queue(context.before);
    queue(context.after);
  }
  let i = 0;
  for (let frame = startFrame; frame < endFrame; frame++) {
    if (points[i + 1]?.[0] === frame) i++;
    const [a, x, y] = points[i];
    const [b, u, v] = points[i + 1] ?? points[i];
    const t = b === a ? 0 : (frame - a) / (b - a);
    queue([frame, Math.round(x + t * (u - x)), Math.round(y + t * (v - y))], compare);
  }
}

async function writeCrops(staged: string, name: string, frame: number, windows: Crop[]) {
  const image = PNG.sync.read(await readFile(path.join(staged, name)));
  const records = [];
  for (const { directory, x, y, width, height, compare } of windows) {
    if (x + width > image.width || y + height > image.height) {
      throw Error(`${directory}/${name} 裁框超出画面 ${image.width}×${image.height}。`);
    }
    const target = new PNG({ width, height });
    PNG.bitblt(image, target, x, y, width, height, 0, 0);
    compare?.(frame, target.data);
    const file = `${directory}/${name}`;
    const bytes = PNG.sync.write(target);
    await writeFile(path.join(staged, file), bytes);
    records.push({ file, x, y, width, height, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  return records;
}

const usage = `用法
  npx tsx .agents/skills/re0-arc7-comic-video/scripts/extract-review-frames.ts 成片.mp4 帧请求.json 新输出目录
  npx tsx .agents/skills/re0-arc7-comic-video/scripts/extract-review-frames.ts --verify 原抽帧目录

拼图或搬移目录后，可用 --verify 按 manifest.json 复核清单中的全图和局部图 SHA-256。只读图片和清单，无需成片。

帧请求示例 {"frames":[{"frame":0,"purpose":"片头首帧"},{"timeMs":428025,"purpose":"黑影吞下天守阁"}]}。
每项填 frame、timeMs 或连续区间。frame 是从 0 开始的显示帧号。timeMs 是从首帧算起的非负整数毫秒，
会提取该时刻正在显示的帧和前后各一帧，首尾只取存在的邻帧。
连续区间示例 {"startFrame":10,"endFrame":14,"purpose":"侧脸","crop":{"width":120,"height":96,"points":[[10,60,32],[13,92,12]]}}。
含首帧，不含 endFrame。crop 可省略。points 依次填 [帧号,左,上]，单点固定，多点从首帧到末帧线性插值。
可在 crop 内加 "context":{"before":[2,30,35],"after":[22,80,12]}，单独补取动作前后的全图和同尺寸局部。
before 帧小于 startFrame，after 帧不小于 endFrame。两帧独立定位，不参与插值和相邻帧差统计。
至少两帧的单点固定裁框可设 crop.deltaThreshold（整数 0–254）。相邻帧任一 RGB 通道绝对差大于阈值的像素只计一次。
ranges[].delta 记录逐对计数和首个峰值帧对。变化包含主体运动、运镜与压缩影响，只用于定位复看。
连续运镜时可在至少九帧的固定地标裁框设 crop.cadence=true。ranges[].cadence 按帧对起始帧奇偶比较 RGB 平均绝对差。
alternating 提示隔帧停跳疑点，low-change 或 irregular-pts 表示变化不足或帧间隔不均。no-pattern 仅表示未见该规律。
同一帧的不同用途会合并。输入视频的每一显示帧都须有唯一源 PTS。
恒定帧率成片可在顶层填 expectedVideo 及其 fps、totalFrames、可选 sha256，核对反馈版本和时间戳。
生成编号 PNG、局部图（如指定）、manifest.json 和 decoder.log。清单核对帧号与哈希，画面仍需实看。`;

async function sha256(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

// Recheck the exact bytes saved at extraction, including same-size replacements.
export async function verifyReviewFrames(outputDirectory: string) {
  const output = path.resolve(outputDirectory);
  const manifest = path.join(output, 'manifest.json');
  if (!(await lstat(manifest)).isFile()) throw Error('manifest.json 须为普通文件。');
  const crop = z.object({ file: z.string().regex(/^crop-[1-9]\d*\/frame-\d{6,}\.png$/), sha256: hashValue });
  const frame = z.object({
    frame: index, file: z.string().regex(/^frame-\d{6,}\.png$/), sha256: hashValue,
    crops: z.array(crop).optional(),
  });
  const { frames } = z.object({ frames: z.array(frame).min(1) }).parse(JSON.parse(await readFile(manifest, 'utf8')));
  const seen = new Set<string>();
  for (const entry of frames) {
    if (Number(entry.file.slice(6, -4)) !== entry.frame) throw Error(`帧号与文件名不符，见 ${entry.file}。`);
    for (const { file, sha256: expected } of [entry, ...(entry.crops ?? [])]) {
      if (seen.has(file)) throw Error(`清单重复登记了 ${file}。`);
      seen.add(file);
      if (file !== entry.file) {
        const dir = path.dirname(file);
        if (path.basename(file) !== entry.file || !(await lstat(path.join(output, dir))).isDirectory()) {
          throw Error(`局部图路径无效，见 ${file}。`);
        }
      }
      const target = path.join(output, file);
      if (!(await lstat(target)).isFile()) throw Error(`${file} 须为普通文件。`);
      if (await sha256(target) !== expected.toLowerCase()) throw Error(`${file} 的 SHA-256 与抽帧清单不符。`);
    }
  }
  return { frames: frames.length, crops: seen.size - frames.length };
}

function fraction(timeBase: string): [bigint, bigint] {
  const units = /^(\d+)\/(\d+)$/.exec(timeBase);
  if (!units || BigInt(units[1]) <= 0n || BigInt(units[2]) <= 0n) {
    throw Error(`无效的视频时间基 ${timeBase}。`);
  }
  return [BigInt(units[1]), BigInt(units[2])];
}

// Compare DTS in packet order. PTS must first be sorted into presentation order for B frames.
export function checkConstantRate(expected: z.infer<typeof expectedVideo>, packets: { dts?: number }[],
  pts: number[], timeBase: [bigint, bigint]) {
  if (pts.length !== expected.totalFrames) throw Error(`实测 ${pts.length} 帧，预期 ${expected.totalFrames} 帧，请核对成片版本。`);
  let last = -Infinity;
  for (const [i, { dts }] of packets.entries()) {
    if (dts === undefined || !Number.isSafeInteger(dts) || dts <= last) throw Error(`视频包 ${i} 的 DTS 缺失或未递增，请检查接缝。`);
    last = dts;
  }
  const raw = Number(timeBase[1]) / (Number(timeBase[0]) * expected.fps);
  // At 24000/1001 fps a 1/24000 time base gives 1001 ticks, even after floating-point division.
  const ticks = Math.abs(raw - Math.round(raw)) <= raw * Number.EPSILON ? Math.round(raw) : raw;
  // Subtracting two independently rounded timestamps can cost one time-base tick.
  const tolerance = Number.isInteger(ticks) ? 0 : 1;
  const bad = pts.findIndex((p, i) => Math.abs(p - pts[0] - i * ticks) > tolerance);
  if (bad >= 0) throw Error(`第 ${bad} 帧的 PTS 与预期 ${expected.fps} 帧/秒不符，请核版本和接缝。`);
}

export async function readSourceTimestamps(video: string, expected?: z.infer<typeof expectedVideo>) {
  const { stdout } = await exec('ffprobe', [
    '-v', 'error', '-select_streams', 'V:0', '-show_packets', '-show_streams',
    '-show_entries', 'packet=pts,dts,duration,flags:stream=index,time_base', '-of', 'json', video,
  ], { maxBuffer });
  const probe = JSON.parse(stdout) as {
    streams?: { index: number; time_base: string }[];
    packets?: { pts?: number; dts?: number; duration?: number; flags?: string }[];
  };
  const stream = probe.streams?.[0];
  if (!stream) throw Error('FFprobe 未找到视频流。');
  const packets = (probe.packets ?? []).filter(packet => !packet.flags?.includes('D'));
  const sourcePts = packets.map(({ pts }) => {
    if (pts === undefined || !Number.isSafeInteger(pts)) throw Error('视频包缺少可精确读取的源 PTS。');
    return pts;
  }).sort((a, b) => a - b);
  if (!sourcePts.length || sourcePts.some((pts, index) => index > 0 && pts === sourcePts[index - 1])) {
    throw Error('无法从 FFprobe 取得唯一的显示帧 PTS。');
  }
  const lastDuration = packets.find(packet => packet.pts === sourcePts.at(-1))?.duration;
  const timeBase = fraction(stream.time_base);
  if (expected) checkConstantRate(expected, packets, sourcePts, timeBase);
  return { stream, sourcePts, lastDuration, timeBase };
}

export function frameAtTime(timeMs: number, sourcePts: readonly number[], timeBase: [bigint, bigint], lastDuration = 0) {
  // Compare in a common integer unit, including for sub-millisecond VFR boundaries.
  const scale = timeBase[0] * 1000n;
  const target = BigInt(sourcePts[0]) * scale + BigInt(timeMs) * timeBase[1];
  const last = BigInt(sourcePts.at(-1)!) * scale;
  const duration = Number.isSafeInteger(lastDuration) && lastDuration > 0 ? BigInt(lastDuration) * scale : 0n;
  if (duration ? target >= last + duration : target > last) throw Error(`请求时刻 ${timeMs} ms 越界。`);
  let low = 0, high = sourcePts.length;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (BigInt(sourcePts[mid]) * scale <= target) low = mid;
    else high = mid;
  }
  return low;
}

function selectExpression(frames: readonly number[], start = 0, end = frames.length): string {
  if (end - start === 1) return `eq(n,${frames[start]})`;
  if (frames[end - 1] - frames[start] === end - start - 1) return `between(n,${frames[start]},${frames[end - 1]})`;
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
  const parsed = frameRequests.safeParse(JSON.parse(requestBytes.toString('utf8')));
  if (!parsed.success && parsed.error.issues.some(i => i.path[0] === 'expectedVideo')) {
    throw Error('expectedVideo 需填帧率 fps、总帧数 totalFrames 和可选的成片 sha256。');
  }
  if (!parsed.success) throw Error('帧请求须包含非空 frames 数组。每项须填写非空用途 purpose，任选零起整数 frame、非负整数 timeMs 或 startFrame 和 endFrame 区间。crop.context 需填 before 和 after 两个裁框点，crop.deltaThreshold 可选 0–254 的整数，crop.cadence 可选布尔值。裁框格式见 --help。');
  const [sourceHash, { stream, sourcePts, timeBase, lastDuration }] = await Promise.all([
    sha256(video), readSourceTimestamps(video, parsed.data.expectedVideo),
  ]);
  const expected = parsed.data.expectedVideo;
  if (expected?.sha256 && expected.sha256.toLowerCase() !== sourceHash) throw Error('成片 SHA-256 与帧请求指定的版本不符。');
  const groups = new Map<number, Set<string>>();
  function add(frame: number, purpose: string) {
    const purposes = groups.get(frame) ?? new Set<string>();
    purposes.add(purpose);
    groups.set(frame, purposes);
  }
  const ranges: ReviewRange[] = [];
  const crops = new Map<number, Crop[]>();
  for (const request of parsed.data.frames) {
    if (request.startFrame !== undefined) {
      const { startFrame, endFrame, purpose } = request;
      if (startFrame >= endFrame || endFrame > sourcePts.length) {
        throw Error(`「${purpose}」的区间 [${startFrame}, ${endFrame}) 为空或越界，视频共 ${sourcePts.length} 帧。`);
      }
      const directory = request.crop ? `crop-${ranges.length + 1}` : undefined;
      const range = { startFrame, endFrame, purpose, directory, pointSamples: 0 };
      if (directory) planCrops(request, range, crops, sourcePts);
      ranges.push(range);
      continue;
    }
    if (request.frame !== undefined) {
      add(request.frame, request.purpose);
      continue;
    }
    const { timeMs, purpose } = request;
    const frame = frameAtTime(timeMs, sourcePts, timeBase, lastDuration);
    for (const [index, label] of ['前一帧', '当帧', '后一帧'].entries()) {
      const n = frame + index - 1;
      if (n >= 0 && n < sourcePts.length) add(n, `${purpose}（${timeMs} ms，${label}）`);
    }
  }
  // Count only distinct point samples, regardless of overlapping ranges or request order.
  const points = new Set(groups.keys());
  for (const range of ranges) {
    if (range.context) {
      add(range.context.before[0], range.purpose + '（动作前）');
      add(range.context.after[0], range.purpose + '（动作后）');
    }
    for (let n = range.startFrame; n < range.endFrame; n++) {
      if (points.has(n)) range.pointSamples++;
      add(n, range.purpose);
    }
  }
  const requested = Array.from(groups.keys()).sort((a, b) => a - b);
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
    for (const { directory } of ranges) if (directory) await mkdir(path.join(staged, directory));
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
      const windows = crops.get(frame);
      frames.push({ frame, pts: expected, purposes: Array.from(purposes), file, sha256: await sha256(target),
        ...(windows && { crops: await writeCrops(staged, file, frame, windows) }) });
    }
    if (await sha256(video) !== sourceHash || !(await readFile(requests)).equals(requestBytes)) {
      throw Error('成片或帧请求在抽取期间发生变化。');
    }
    const manifest = {
      ...(expected && { expectedVideo: expected }),
      source: { file: video, sha256: sourceHash, streamIndex: stream.index, timeBase: stream.time_base, frameCount: sourcePts.length },
      requests: { file: requests, sha256: createHash('sha256').update(requestBytes).digest('hex') },
      decoder: { passes: 1, timeBase: decoderTimeBase, verifiedFrameCount: checked.length, log: 'decoder.log' },
      ...(ranges.length && { ranges }),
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
  if (args.length === 2 && args[0] === '--verify' && args[1] !== '--help') {
    verifyReviewFrames(args[1]).then(({ frames, crops }) => {
      console.log(`已复核 ${frames} 张全图和 ${crops} 张局部图，SHA-256 与抽帧清单一致。`);
    }).catch((error: Error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
  } else if (args.length !== 3 || args.includes('--help') || args[0] === '--verify') {
    console.log(usage);
    if (!args.includes('--help')) process.exitCode = 1;
  } else {
    extractReviewFrames(args[0], args[1], args[2]).then(manifest => {
      for (const r of manifest.ranges ?? []) {
        console.log(`${r.purpose}　单点请求覆盖 ${r.pointSamples}/${r.endFrame - r.startFrame} 帧，已连续取齐${r.directory ? '，局部图见 ' + r.directory : ''}。`);
        if (r.context) console.log(`${r.directory} 另取第 ${r.context.before[0]} 和 ${r.context.after[0]} 帧，请对照全图与局部复核动作前后的姿势。`);
        if (r.delta) {
          const { fromFrame, toFrame, changedPixels } = r.delta.peak;
          console.log(`${r.directory} 变化像素峰值在第 ${fromFrame} 至 ${toFrame} 帧，${changedPixels} 个像素超过阈值 ${r.delta.threshold}。仅供定位，结果包含主体运动、运镜与压缩影响。`);
        }
        if (r.cadence) {
          const { status, evenMedianMae, oddMedianMae, alternatingGroups, groups } = r.cadence;
          console.log(`${r.directory} 隔帧变化筛查 ${status}，偶、奇帧起算的 RGB 平均绝对差中位数为 ${evenMedianMae.toFixed(3)}、${oddMedianMae.toFixed(3)}，交替 ${alternatingGroups}/${groups} 组。请对照相机轨迹原速复看。`);
        }
      }
      console.log(`已核对并提取 ${manifest.frames.length} 帧，清单位于 ${path.resolve(args[2], 'manifest.json')}。`);
    }).catch((error: Error & { stderr?: string }) => {
      console.error(error.stderr?.trim().split('\n').slice(-6).join('\n') || error.message);
      process.exitCode = 1;
    });
  }
}
