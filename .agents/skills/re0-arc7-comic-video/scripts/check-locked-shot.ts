import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const index = z.int().nonnegative(), size = z.int().positive(), name = z.string().regex(/\S/);
const rect = z.tuple([index, index, size, size]); // left, top, width, height in decoded pixels
const minEdgeRatio = z.number().positive().max(1).optional();
const step = z.strictObject({ maxStepPx: z.number().positive(), radius: size.max(64) })
  .refine(s => s.maxStepPx < s.radius, '搜索半径须大于允许的单帧位移。');
const plan = z.strictObject({
  startFrame: index,
  frameCount: z.int().min(2),
  still: z.record(name, z.strictObject({ rect, maxMae: z.number().nonnegative().max(255), minEdgeRatio })),
  motion: z.record(name, z.strictObject({ rect, minMae: z.number().positive().max(255), minEdgeRatio, step: step.optional() })),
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

// Estimate translation of a distinctive texture inside a fixed window. Repeated
// patterns can have several equally good matches, so report those for review.
function matchStep(prev: Buffer, cur: Buffer, stride: number, [x, y, w, h]: z.infer<typeof rect>, radius: number) {
  const samples: number[] = [];
  let low = 255, high = 0;
  for (let row = y; row < y + h; row += Math.ceil(h / 24)) {
    for (let col = x; col < x + w; col += Math.ceil(w / 24)) {
      const i = row * stride + col;
      samples.push(i);
      low = Math.min(low, prev[i]);
      high = Math.max(high, prev[i]);
    }
  }
  if (low === high) return;
  let best = Infinity, dx = 0, dy = 0, tied = false;
  for (let v = -radius; v <= radius; v++) {
    for (let u = -radius; u <= radius; u++) {
      const offset = v * stride + u;
      let sum = 0;
      for (const i of samples) {
        sum += Math.abs(prev[i] - cur[i + offset]);
        if (sum > best) break;
      }
      if (sum === best) tied = true;
      if (sum < best) { best = sum; dx = u; dy = v; tied = false; }
    }
  }
  if (!tied) return { dx, dy, px: Math.hypot(dx, dy), residualMae: best / samples.length };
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
  const prepare = <T extends { rect: z.infer<typeof rect>, minEdgeRatio?: number, step?: z.infer<typeof step> }>(areas: Record<string, T>) =>
    Object.fromEntries(Object.entries(areas).map(([key, area]) => {
      const [x, y, w, h] = area.rect;
      if (x + w > width || y + h > height) throw Error(`选区「${key}」超出视频画面。`);
      if (area.step && Math.min(x, y, width - x - w, height - y - h) < area.step.radius) {
        throw Error(`选区「${key}」的搜索范围超出视频画面。`);
      }
      const tracking = area.minEdgeRatio === undefined ? {} : {
        edges: { weakest: Infinity, strongest: -1, weakestFrame: startFrame, strongestFrame: startFrame, ratio: 0 },
      };
      const movement = !area.step ? {} : { displacement: {
        peak: null as (NonNullable<ReturnType<typeof matchStep>> & { frame: number }) | null,
        ambiguousFrame: null as number | null,
      } };
      const result = { ...area, ...tracking, ...movement, peakMae: 0, peakFrame: startFrame + 1, passed: false };
      return [key, result] as const;
    }));
  const background = prepare(still), subject = prepare(motion);
  const regions = [...Object.values(background), ...Object.values(subject)];
  const textured = regions.flatMap(({ rect, edges }) => edges ? [{ rect, edges }] : []);
  const tracked = Object.values(subject).flatMap(({ rect, step, displacement }) =>
    step && displacement ? [{ rect, step, displacement }] : []);
  const reference = Buffer.alloc(width * height), plane = Buffer.alloc(reference.length);
  const previous = tracked.length ? Buffer.alloc(reference.length) : undefined;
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
        if (previous && frame > startFrame) {
          for (const { rect, step, displacement } of tracked) {
            const match = matchStep(previous, plane, width, rect, step.radius);
            if (!match) displacement.ambiguousFrame ??= frame;
            else if (!displacement.peak || match.px > displacement.peak.px) displacement.peak = { ...match, frame };
          }
        }
        if (previous) plane.copy(previous);
        frame++;
      }
    }
    if ((await closed)[0] !== 0 || used || frame !== end) throw Error('视频解码失败或请求的帧不全。' + diagnostic);
  } finally {
    if (decoder.exitCode === null) decoder.kill();
  }
  for (const area of Object.values(background)) area.passed = area.peakMae <= area.maxMae;
  for (const area of Object.values(subject)) {
    area.passed = area.peakMae >= area.minMae;
    const { step, displacement } = area;
    if (step && displacement) {
      area.passed &&= displacement.ambiguousFrame === null && !!displacement.peak && displacement.peak.px <= step.maxStepPx;
    }
  }
  for (const area of regions) {
    const { edges, minEdgeRatio } = area;
    if (edges && minEdgeRatio !== undefined) {
      // No visible edges means this region cannot verify texture retention.
      edges.ratio = edges.strongest ? edges.weakest / edges.strongest : 0;
      area.passed &&= edges.ratio >= minEdgeRatio;
    }
  }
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
    console.log('两类选区均可加 minEdgeRatio（大于 0 且不超过 1）。edges.ratio 是逐帧横纵相邻像素平均绝对灰度差的最小值与最大值之比。全段无纹理时按 0 计。');
    console.log('连续平移动作可在 motion 区加 step 如 {"maxStepPx":4,"radius":16}。以固定纹理区估算相邻帧位移，半径大于限值且不超过 64，四周须留足搜索范围。peak.frame 为位移最大的一对帧的后一帧。无纹理或并列匹配记 ambiguousFrame，需换区复核。');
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
