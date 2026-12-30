import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const point = z.tuple([z.number(), z.number()]);
const frame = z.int().nonnegative();
const weapon = z.strictObject({
  grip: point, tip: point, guardPx: z.number().nonnegative(),
  state: z.enum(['forming', 'whole', 'broken']),
});
const track = z.strictObject({
  hand: z.string().trim().min(1),
  maxStepPx: z.number().positive(), minBladePx: z.number().positive(),
  samples: z.array(z.strictObject({
    frame, palm: point, axisDeg: z.number(), weapon: weapon.optional(),
  })).nonempty(),
  hits: z.array(z.strictObject({ frame, point, breaks: z.boolean() })),
});
const plan = z.strictObject({
  startFrame: frame, frameCount: z.int().positive(),
  maxGapPx: z.number().nonnegative(), maxAngleDeg: z.number().nonnegative().max(180),
  tracks: z.array(track).nonempty(),
});
type Point = z.infer<typeof point>;
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Both layers must be measured in the same space, before screen shake and particle effects.
export function checkGrip(input: unknown) {
  const { startFrame, frameCount, maxGapPx, maxAngleDeg, tracks } = plan.parse(input);
  const issues: { hand: string; frame: number; reason: string; measured?: number }[] = [];
  if (new Set(tracks.map(t => t.hand)).size !== tracks.length) throw Error('同一只手须用一条连续轨迹。');
  const results = tracks.map(({ hand, samples, hits, minBladePx, maxStepPx }) => {
    if (samples.length !== frameCount || samples.some((p, i) => p.frame !== startFrame + i)) {
      throw Error(hand + ' 的手部轨迹须连续覆盖全段，含空手和回弹。');
    }
    const flag = (frame: number, reason: string, measured?: number) => issues.push({ hand, frame, reason, measured });
    let whole = 0, shortest = Infinity, maxStep = 0, maxGap = 0, maxAngle = 0;
    for (const [i, { frame, palm, axisDeg, weapon: w }] of samples.entries()) {
      const step = i ? distance(palm, samples[i - 1].palm) : 0;
      maxStep = Math.max(step, maxStep);
      if (step > maxStepPx) flag(frame, '掌心跳位', step);
      if (!w) continue;
      const gap = distance(w.grip, palm);
      if (gap > maxGapPx) flag(frame, '握点脱手', gap);
      maxGap = Math.max(gap, maxGap);
      const length = distance(w.tip, w.grip);
      if (!length) throw Error(hand + ' 第 ' + frame + ' 帧的柄尖重合，无法核对朝向。');
      const angle = Math.atan2(w.tip[1] - w.grip[1], w.tip[0] - w.grip[0]) * 180 / Math.PI;
      const delta = Math.abs(((angle - axisDeg) % 360 + 540) % 360 - 180);
      if (delta > maxAngleDeg + 1e-8) flag(frame, '刃向偏离手中握轴', delta);
      maxAngle = Math.max(maxAngle, delta);
      if (w.state === 'whole') {
        whole++;
        const blade = length - w.guardPx;
        shortest = Math.min(blade, shortest);
        if (blade < minBladePx) flag(frame, '护手外剑身过短', blade);
      }
    }
    if (!whole) flag(startFrame, '整段没有完整剑刃');
    for (const [i, hit] of hits.entries()) {
      const at = hit.frame - startFrame;
      if (at < 0 || at >= frameCount || (i && hit.frame <= hits[i - 1].frame)) {
        throw Error(hand + ' 的接触帧须在轨迹内严格递增。');
      }
      const current = samples[at].weapon;
      if (current?.state !== 'whole') flag(hit.frame, '接触时剑刃不完整');
      else {
        const miss = distance(current.tip, hit.point);
        if (miss > maxGapPx) flag(hit.frame, '剑尖未到接触点', miss);
      }
      if (hit.breaks) {
        if (at === 0 || at + 1 >= frameCount) throw Error('碎裂需要接触前后各一帧。');
        if (samples[at - 1].weapon?.state !== 'whole') flag(hit.frame - 1, '接触前剑刃不完整');
        if (samples[at + 1].weapon?.state !== 'broken') flag(hit.frame + 1, '接触后一帧未见断刃');
      }
    }
    return { hand, whole, hits: hits.length, shortestBladePx: whole ? shortest : null,
      maxStepPx: maxStep, maxGapPx: maxGap, maxAngleDeg: maxAngle };
  });
  return { passed: !issues.length, startFrame, frameCount, results, issues,
    scope: '只查给定轨迹和接触点。手指、袖口、成片遮挡、运镜裁切和实际碰撞仍须看图。' };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [file, ...rest] = process.argv.slice(2);
    if (file === '--help') console.log('用法 npx tsx check-grip.ts 握剑轨迹.json\n按手逐帧核握点、朝向、露出的剑长和剑尖触击。格式见 production-pipeline.md 的「握剑轨迹」。');
    else {
      if (!file || rest.length) throw Error('请提供一份握剑轨迹 JSON。');
      const report = checkGrip(JSON.parse(await readFile(file, 'utf8')));
      console.log(JSON.stringify(report, null, 2));
      if (!report.passed) process.exitCode = 2;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
