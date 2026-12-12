import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const text = z.string().trim().min(1);
const frame = z.int().nonnegative();
const timeline = z.object({
  fps: z.number().positive(),
  frames: z.int().positive().optional(),
  shots: z.array(z.object({
    id: text, startFrame: frame, endFrame: frame,
    words: z.array(z.object({ char: z.string().refine(s => [...s].length === 1), t: z.number().nonnegative() })).optional(),
  })).nonempty(),
});
const actions = z.array(z.strictObject({
  id: text, result: text, token: text, occurrence: z.int().positive().optional(),
  charIndex: frame.default(0), offsetMs: z.number().default(0),
  art: text.optional(), returnFrom: text.optional(), firstFrame: frame.optional(), basis: text.optional(),
}).refine(a => (a.art === undefined) !== (a.firstFrame === undefined), '每个动作只能选 art 或 firstFrame 其中一项。')
  .refine(a => !a.returnFrom || (a.art && a.returnFrom !== a.art), '回切须指定不同的 returnFrom 和 art。')
  .refine(a => a.basis || (a.firstFrame === undefined && a.offsetMs === 0), '实测首帧或有意错开词位时请在 basis 写明依据。')).nonempty();
const visuals = z.object({
  fps: z.number().positive().optional(),
  frames: z.int().positive().optional(),
  parts: z.array(z.object({
    id: text, startFrame: frame, frames: z.int().positive(),
    cuts: z.array(z.object({ at: z.number().nonnegative(), art: text })).optional(),
    originals: z.array(z.array(z.string())).optional(),
  })),
});
type Action = z.infer<typeof actions>[number];
type Shot = z.infer<typeof timeline>['shots'][number];
type Part = z.infer<typeof visuals>['parts'][number];

// Time is in absolute seconds. Discard only floating point noise at an exact frame boundary.
const displayFrame = (seconds: number, fps: number) => Math.ceil(seconds * fps - 1e-7) || 0;

function wordTime(shot: Shot, action: Action) {
  const { id, token, occurrence, charIndex } = action;
  const words = shot.words;
  if (!words?.length || words.some((w, i) => i > 0 && w.t < words[i - 1]!.t)) throw Error(id + ' 缺少按时间排列的逐字词位。');
  const chars = [...token];
  if (charIndex >= chars.length) throw Error(id + ' 的 charIndex 超出触发词。');
  const starts = words.flatMap((_, i) => chars.every((c, k) => words[i + k]?.char === c) ? [i] : []);
  if (starts.length > 1 && occurrence === undefined) throw Error(id + ' 多次出现「' + token + '」，请指定 occurrence。');
  const start = starts[(occurrence ?? 1) - 1];
  if (start === undefined) throw Error(id + ' 找不到指定的「' + token + '」。');
  return words[start + charIndex]!.t;
}

// Resolve the FIRST use, even when a flashback removes the picture and a later cut brings it back.
function imageRuns(shot: Shot, part: Part | undefined, fps: number) {
  const { id, startFrame, endFrame } = shot;
  if (!part || part.startFrame !== startFrame || part.frames !== endFrame - startFrame) {
    throw Error(id + ' 缺画面清单或帧范围与配音时间线不符。');
  }
  if (!part.cuts?.length) {
    if (part.originals?.length !== 1 || !part.originals[0]?.[0]) throw Error(id + ' 无法确定用图顺序，请提供 cuts 或实测首帧。');
    return [{ frame: startFrame, art: part.originals[0][0] }];
  }
  const runs = part.cuts.map(c => ({ frame: displayFrame(c.at, fps), art: c.art }));
  if (runs[0]!.frame !== startFrame || runs.some((r, i) => r.frame >= endFrame || (i && r.frame <= runs[i - 1]!.frame))) {
    throw Error(id + ' 切点须从镜头首帧开始，按显示帧严格递增且不能越界。');
  }
  return runs;
}

export function checkActionTiming(timing: unknown, plan: unknown, manifest?: unknown) {
  const { fps, shots, frames: total } = timeline.parse(timing);
  const pictures = manifest === undefined ? undefined : visuals.parse(manifest);
  const parts = pictures?.parts ?? [];
  if ((pictures?.fps !== undefined && pictures.fps !== fps) ||
      (pictures?.frames !== undefined && total !== undefined && pictures.frames !== total)) {
    throw Error('画面清单与时间线的帧率或总帧数不符。');
  }
  if (new Set(shots.map(s => s.id)).size !== shots.length || new Set(parts.map(p => p.id)).size !== parts.length) {
    throw Error('镜号重复，无法核对。');
  }
  const limit = total ?? pictures?.frames ?? Infinity;
  if (shots.some((s, i) => s.startFrame >= s.endFrame || s.endFrame > limit ||
      (i > 0 && s.startFrame < shots[i - 1]!.endFrame))) throw Error('镜头帧范围无效、重叠或越界。');
  const frames: { frame: number; purpose: string }[] = [];
  const checks = actions.parse(plan).map(a => {
    const shot = shots.find(s => s.id === a.id);
    if (!shot) throw Error('时间线缺少镜号 ' + a.id);
    const { startFrame, endFrame } = shot;
    const tokenTime = wordTime(shot, a);
    const target = displayFrame(tokenTime + a.offsetMs / 1000, fps);
    const runs = a.art ? imageRuns(shot, parts.find(p => p.id === a.id), fps) : [];
    const first = a.firstFrame ?? runs.find((r, i) =>
      r.art === a.art && (!a.returnFrom || runs[i - 1]?.art === a.returnFrom)
    )?.frame;
    const label = a.id + ' ' + a.result;
    if (first === undefined) throw Error(label + ' 未使用指定结果图 ' + a.art);
    if (tokenTime * fps < startFrame - 1e-7 ||
        [displayFrame(tokenTime, fps), first, target].some(f => f < startFrame || f >= endFrame)) {
      throw Error(label + ' 词位、计划或实测首帧越出本镜。');
    }
    const sample = (n: number, reason: string) => {
      if (n >= startFrame && n < endFrame) frames.push({ frame: n, purpose: label + ' · ' + reason });
    };
    sample(startFrame, '段首');
    if (target > startFrame) sample(Math.floor((startFrame + target - 1) / 2), '铺垫中段');
    for (const run of runs) if (run.frame > startFrame && run.frame < target) sample(run.frame, '铺垫换图或变焦');
    sample(target - 1, '计划前一帧');
    sample(target, '计划入画');
    sample(first - 1, '首现前一帧');
    sample(first, '首次出现');
    sample(first + 1, '首现后一帧');
    return { ...a, tokenTime, targetFrame: target, firstFrame: first, deltaFrames: first - target };
  });
  return { fps, timingMatched: checks.every(c => c.deltaFrames === 0), visualReview: 'required', checks, frames };
}

const usage = `npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-action-timing.ts 时间线.json 动作.json [画面清单.json]
动作数组示例 [{"id":"22B","token":"捂着","result":"昴捂眼","art":"22B"}]
同图裁切或局部动效用 firstFrame 和 basis 代替 art。重复词用从 1 起的 occurrence，词内按从 0 起的 charIndex 定位。
仅回切时用 returnFrom 指定前一幅图。若叙事要求与词位错开，预先填 offsetMs 和 basis。
输出可直接交给 extract-review-frames.ts。deltaFrames 负数为早，正数为晚。差异返回 2，输入错误返回 1。`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--help') console.log(usage);
  else if (args.length < 2 || args.length > 3) { console.error(usage); process.exitCode = 1; }
  else {
    try {
      const files = await Promise.all(args.map(file => readFile(file)));
      const inputs = files.map((bytes, i) => ({ file: args[i], sha256: createHash('sha256').update(bytes).digest('hex') }));
      const [timing, plan, manifest] = files.map(bytes => JSON.parse(bytes.toString('utf8')));
      const report = checkActionTiming(timing, plan, manifest);
      console.log(JSON.stringify({ inputs, ...report }, null, 2));
      if (!report.timingMatched) process.exitCode = 2;
    } catch (e) {
      console.error(e instanceof Error ? e.message : String(e));
      process.exitCode = 1;
    }
  }
}
