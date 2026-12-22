import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const index = z.int().nonnegative(), size = z.int().positive(), name = z.string().regex(/\S/);
const rect = z.tuple([index, index, size, size]); // left, top, width, height in decoded pixels
const plan = z.strictObject({
  startFrame: index,
  frameCount: z.int().min(2),
  still: z.record(name, z.strictObject({
    rect, maxMae: z.number().nonnegative().max(255), minEdgeRatio: z.number().positive().max(1).optional(),
  })),
  motion: z.record(name, z.strictObject({ rect, minMae: z.number().positive().max(255) })),
});

function difference(reference: Buffer, plane: Buffer, stride: number, [x, y, w, h]: z.infer<typeof rect>) {
  let total = 0;
  for (let row = y; row < y + h; row++) {
    const start = row * stride + x;
    for (let i = start; i < start + w; i++) total += Math.abs(plane[i] - reference[i]);
  }
  return total / (w * h);
}

// A brief loss of low-contrast texture can fall below the MAE limit.
function edgeStrength(plane: Buffer, stride: number, [x, y, w, h]: z.infer<typeof rect>) {
  let total = 0;
  for (let row = y; row < y + h; row++) {
    const start = row * stride + x;
    for (let i = start; i < start + w; i++) {
      if (i > start) total += Math.abs(plane[i] - plane[i - 1]);
      if (row > y) total += Math.abs(plane[i] - plane[i - stride]);
    }
  }
  const pairs = (w - 1) * h + (h - 1) * w;
  return pairs ? total / pairs : 0;
}

export async function checkLockedShot(video: string, config: unknown) {
  const input = path.resolve(video);
  const { startFrame, frameCount, still, motion } = plan.parse(config);
  const end = startFrame + frameCount;
  if (!Number.isSafeInteger(end)) throw Error('帧范围超出安全整数。');
  if (!Object.keys(still).length || !Object.keys(motion).length) throw Error('静止区和动作区各须指定至少一处。');
  const stream = JSON.parse(execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'V:0', '-show_entries', 'stream=width,height', '-of', 'json', input,
  ], { encoding: 'utf8' })).streams[0];
  if (!stream?.width || !stream.height) throw Error('未找到视频画面。');
  const { width, height } = stream;
  const prepare = <T extends { rect: z.infer<typeof rect>, minEdgeRatio?: number }>(areas: Record<string, T>) =>
    Object.fromEntries(Object.entries(areas).map(([key, area]) => {
      const [x, y, w, h] = area.rect;
      if (x + w > width || y + h > height) throw Error(`选区「${key}」超出视频画面。`);
      const tracking = area.minEdgeRatio === undefined ? {} : {
        edges: { weakest: Infinity, strongest: -1, weakestFrame: startFrame, strongestFrame: startFrame, ratio: 0 },
      };
      const result = { ...area, ...tracking, peakMae: 0, peakFrame: startFrame + 1, passed: false };
      return [key, result] as const;
    }));
  const background = prepare(still), subject = prepare(motion);
  const textured = Object.values(background).flatMap(({ rect, edges }) => edges ? [{ rect, edges }] : []);
  const regions = [...Object.values(background), ...Object.values(subject)];
  // Keep only the first frame and the current frame, regardless of interval length.
  const reference = Buffer.alloc(width * height), plane = Buffer.alloc(reference.length);
  const decoder = spawn('ffmpeg', [
    '-v', 'error', '-nostdin', '-xerror', '-threads', '1', '-filter_threads', '1', '-noautorotate', '-i', input, '-map', '0:V:0',
    '-vf', `trim=start_frame=${startFrame}:end_frame=${end},scale=out_range=full,format=gray`,
    '-threads', '1', '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  let diagnostic = '', used = 0, frame = startFrame;
  decoder.stderr.setEncoding('utf8').on('data', chunk => { diagnostic = (diagnostic + chunk).slice(-2048); });
  const closed = once(decoder, 'close').catch(() => [-1]);
  try {
    for await (const chunk of decoder.stdout) {
      for (let pos = 0; pos < chunk.length;) {
        const copied = chunk.copy(plane, used, pos);
        used += copied;
        pos += copied;
        if (used < plane.length) continue;
        used = 0;
        if (frame === startFrame) plane.copy(reference);
        else for (const area of regions) {
          const mae = difference(reference, plane, width, area.rect);
          if (mae > area.peakMae) { area.peakMae = mae; area.peakFrame = frame; }
        }
        for (const { rect, edges } of textured) {
          const strength = edgeStrength(plane, width, rect);
          if (strength < edges.weakest) { edges.weakest = strength; edges.weakestFrame = frame; }
          if (strength > edges.strongest) { edges.strongest = strength; edges.strongestFrame = frame; }
        }
        frame++;
      }
    }
    if ((await closed)[0] !== 0 || used || frame !== end) throw Error('视频解码失败或请求的帧不全。' + diagnostic);
  } finally {
    if (decoder.exitCode === null) decoder.kill();
  }
  for (const area of Object.values(background)) {
    area.passed = area.peakMae <= area.maxMae;
    const { edges, minEdgeRatio } = area;
    if (edges && minEdgeRatio !== undefined) {
      // No visible edges means this region cannot verify texture retention.
      edges.ratio = edges.strongest ? edges.weakest / edges.strongest : 0;
      area.passed &&= edges.ratio >= minEdgeRatio;
    }
  }
  for (const area of Object.values(subject)) area.passed = area.peakMae >= area.minMae;
  return {
    passed: regions.every(area => area.passed), video, width, height, startFrame, frameCount,
    units: '原尺寸像素 [左,上,宽,高]，相对起始帧的平均绝对灰度差（全范围 0–255），帧号从零开始。',
    still: background, motion: subject,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args.includes('--help')) {
    console.log('用法 npx tsx check-locked-shot.ts 片段.mp4 配置.json\n零基 startFrame 和 frameCount 覆盖至少两帧。still、motion 各按名称提供 rect [左,上,宽,高]，分别指定 maxMae、minMae，单位为全范围 8 位灰度值。');
    console.log('静止区可加 minEdgeRatio（大于 0 且不超过 1）。edges.ratio 是逐帧横纵相邻像素平均绝对灰度差的最小值与最大值之比。全段无纹理时按 0 计。');
    if (!args.includes('--help')) process.exitCode = 1;
  } else try {
    const report = await checkLockedShot(args[0], JSON.parse(readFileSync(args[1], 'utf8')));
    console.log(JSON.stringify(report, null, 2));
    if (!report.passed) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
