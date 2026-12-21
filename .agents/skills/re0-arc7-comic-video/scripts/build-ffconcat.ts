import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { readSourceTimestamps } from './extract-review-frames.js';

const localFile = z.string().refine(file =>
  file.trim() !== '' && !/[\r\n\0]|^[\/\\]{2}|^[^\/\\]*:/.test(file));
const manifest = z.object({
  fps: z.number().positive().max(1_000_000),
  parts: z.array(z.object({ file: localFile, frames: z.int().positive() })).nonempty(),
});

export function buildFfconcat(input: unknown) {
  const parsed = manifest.safeParse(input);
  if (!parsed.success) throw Error('请提供有效的帧率 fps 和非空 parts，每段须有本地文件路径 file 和正整数帧数 frames。');
  const { fps, parts } = parsed.data;
  const lines = ['ffconcat version 1.0'];
  let totalFrames = 0, startUs = 0;
  for (const { file, frames } of parts) {
    totalFrames += frames;
    // The concat demuxer adds integer microseconds. Round boundaries, never isolated durations.
    const endUs = Math.round(totalFrames * 1_000_000 / fps);
    if (!Number.isSafeInteger(totalFrames) || !Number.isSafeInteger(endUs) || endUs <= startUs) {
      throw Error('累计帧数或微秒时长超出可用范围。');
    }
    const us = endUs - startUs;
    lines.push("file '" + file.replaceAll("'", "'\\''") + "'", 'duration ' +
      Math.floor(us / 1_000_000) + '.' + String(us % 1_000_000).padStart(6, '0'));
    startUs = endUs;
  }
  return { fps, totalFrames, ffconcat: lines.join('\n') + '\n' };
}

const usage = `用法
  npx tsx .agents/skills/re0-arc7-comic-video/scripts/build-ffconcat.ts 分段.json [--check 成片.mp4]

分段示例 {"fps":24,"parts":[{"file":"parts/01.mp4","frames":80}]}。
frames 填每段实解帧数。相对路径从生成的 ffconcat 所在目录算起。
默认向标准输出写 ffconcat 清单。加 --check 时只核成片的视频包帧数、显示时间戳和解码顺序。`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: {
      help: { type: 'boolean' }, check: { type: 'string' },
    } });
    if (values.help) console.log(usage);
    else {
      if (positionals.length !== 1) throw Error(usage);
      const { fps, totalFrames, ffconcat } = buildFfconcat(JSON.parse(await readFile(positionals[0], 'utf8')));
      if (values.check === undefined) process.stdout.write(ffconcat);
      else {
        const video = path.resolve(values.check);
        if (!localFile.safeParse(values.check).success || !(await stat(video)).isFile()) throw Error('请指定本地成片。');
        const { stream } = await readSourceTimestamps(video, { fps, totalFrames });
        console.log(JSON.stringify({ fps, totalFrames, timeBase: stream.time_base, passed: true }));
      }
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
