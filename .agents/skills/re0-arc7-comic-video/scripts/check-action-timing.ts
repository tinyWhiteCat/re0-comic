import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { readEffects, summarizeFoleySources } from './foley-sources.js';

export { summarizeFoleySources };

const text = z.string().trim().min(1);
const frame = z.int().nonnegative();
const span = z.object({ id: text, startFrame: frame, endFrame: frame });
const char = z.string().refine(s => [...s].length === 1);
const timeline = z.object({
  fps: z.number().positive(),
  frames: z.int().positive().optional(),
  shots: z.array(span.extend({
    words: z.array(z.object({ char, t: z.number().nonnegative() })).optional(),
    chars: z.array(z.object({ char, start: z.number().nonnegative() })).optional(),
  })).nonempty(),
  visualShots: z.array(span).nonempty().optional(),
});
const foley = z.array(z.strictObject({
  id: text, offsetMs: z.number().default(0), basis: text.optional(), stopBeforeVisualId: text.optional(),
}).refine(f => f.offsetMs === 0 || f.basis, '拟音有意提前或延后时请写明 basis。')).nonempty();
const beat = z.strictObject({ frame, label: text });
const cue = z.strictObject({ token: text, occurrence: z.int().positive().optional(), charIndex: frame.optional() });
const actions = z.array(z.strictObject({
  id: text, result: text, ...cue.shape, charIndex: frame.default(0), offsetMs: z.number().default(0),
  art: text.optional(), returnFrom: text.optional(), firstFrame: frame.optional(), visualId: text.optional(), basis: text.optional(),
  firstFrameShotId: text.optional(),
  holdThrough: cue.optional(),
  progress: z.array(beat).min(3, 'progress 至少要写出起点、中间状态和结果。').optional(),
  foley: foley.optional(),
  followThrough: z.array(beat.extend({
    foley: foley.optional(), expectedFrames: z.int().positive().optional(), reviewAllFrames: z.boolean().optional(),
  })).nonempty().optional(),
}).refine(a => [a.art, a.firstFrame, a.visualId].filter(v => v !== undefined).length === 1,
  '每个动作须从 art、firstFrame、visualId 里选一项。')
  .refine(a => !a.firstFrameShotId || a.firstFrame !== undefined, 'firstFrameShotId 只适用于实测 firstFrame。')
  .refine(a => !a.holdThrough || a.visualId, 'holdThrough 需要 visualId 提供画面段起止帧。')
  .refine(a => !a.returnFrom || (a.art && a.returnFrom !== a.art), '回切须指定不同的 returnFrom 和 art。')
  .refine(a => a.basis || (a.firstFrame === undefined && a.offsetMs === 0), '实测首帧或有意错开词位时请在 basis 写明依据。')).nonempty();
const visuals = z.object({
  fps: z.number().positive().optional(),
  frames: z.int().positive().optional(),
  parts: z.array(z.object({
    id: text, startFrame: frame, frames: z.int().positive(),
    cuts: z.array(z.object({ at: z.number().nonnegative(), frame: frame.optional(), art: text })).optional(),
    originals: z.array(z.array(z.string())).optional(),
  })),
});
type Action = z.infer<typeof actions>[number];
type Shot = z.infer<typeof timeline>['shots'][number];
type Part = z.infer<typeof visuals>['parts'][number];
type ReviewFrame = { frame: number; purpose: string } |
  { frame?: never; startFrame: number; endFrame: number; purpose: string };
type FoleyStop = { visualId: string; cutFrame: number; last: number; deltaMs: number; matched: boolean };

// Time is in absolute seconds. Discard only floating point noise at an exact frame boundary.
const displayFrame = (seconds: number, fps: number) => Math.ceil(seconds * fps - 1e-7) || 0;
const inShot = (n: number, shot: Shot) => n >= shot.startFrame && n < shot.endFrame;

function wordTime(shot: Shot, { token, occurrence, charIndex }: z.infer<typeof cue>) {
  const { id } = shot;
  if (shot.words && shot.chars) throw Error(id + ' 同一镜请只提供一套字级时码。');
  const words = shot.words ?? shot.chars?.map(({ char, start }) => ({ char, t: start }));
  if (!words?.length || words.some((w, i) => i > 0 && w.t < words[i - 1]!.t)) throw Error(id + ' 缺少按时间排列的逐字词位。');
  const chars = [...token];
  // The entry cue defaults to index 0 in the schema. A hold defaults to the last character.
  charIndex ??= chars.length - 1;
  if (charIndex >= chars.length) throw Error(id + ' 的 charIndex 超出触发词。');
  const starts = words.flatMap((_, i) => chars.every((c, k) => words[i + k]?.char === c) ? [i] : []);
  if (starts.length > 1 && occurrence === undefined) throw Error(id + ' 多次出现「' + token + '」，请指定 occurrence。');
  const start = starts[(occurrence ?? 1) - 1];
  if (start === undefined) throw Error(id + ' 找不到指定的「' + token + '」。');
  return { startTime: words[start]!.t, time: words[start + charIndex]!.t };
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

function checkSpans(spans: z.infer<typeof span>[], limit: number, label: string) {
  if (new Set(spans.map(s => s.id)).size !== spans.length) throw Error(label + '镜号重复，无法核对。');
  if (spans.some((s, i) => s.startFrame >= s.endFrame || s.endFrame > limit ||
      (i > 0 && s.startFrame < spans[i - 1]!.endFrame))) throw Error(label + '帧范围无效、重叠或越界。');
}

// One narration segment may open on the preceding picture before changing composition.
function heldCuts(parts: Part[], fps: number, checks: { id: string; firstFrame: number }[]) {
  const ending = new Map(parts.map(p => [p.startFrame + p.frames, p]));
  return parts.flatMap(part => {
    const { id, startFrame, cuts } = part;
    const previous = ending.get(startFrame);
    if (!previous) return [];
    const art = previous.cuts?.at(-1)?.art ?? (previous.originals?.length === 1 ? previous.originals[0]?.[0] : undefined);
    const opening = cuts?.[0]?.art ?? (part.originals?.length === 1 ? part.originals[0]?.[0] : undefined);
    if (!art || art !== opening) return [];
    const run = imageRuns({ id, startFrame, endFrame: startFrame + part.frames }, part, fps).find(r => r.art !== art);
    return [{ id, previousId: previous.id, startFrame, firstChangeFrame: run?.frame ?? null,
      heldFrames: run ? run.frame - startFrame : part.frames,
      listed: !!run && checks.some(c => c.id === id && c.firstFrame === run.frame) }];
  });
}

export function checkActionTiming(timing: unknown, plan: unknown, manifest?: unknown, soundPlan?: unknown) {
  const { fps, shots, visualShots, frames: total } = timeline.parse(timing);
  const sound = soundPlan === undefined ? undefined : readEffects(soundPlan);
  if (sound && sound.fps !== fps) throw Error('音效表与时间线的帧率不符。');
  const pictures = manifest === undefined ? undefined : visuals.parse(manifest);
  const parts = pictures?.parts ?? [];
  if ((pictures?.fps !== undefined && pictures.fps !== fps) ||
      (pictures?.frames !== undefined && total !== undefined && pictures.frames !== total)) {
    throw Error('画面清单与时间线的帧率或总帧数不符。');
  }
  if (new Set(parts.map(p => p.id)).size !== parts.length) throw Error('画面清单镜号重复，无法核对。');
  const declaredFrames = total ?? pictures?.frames;
  const soundFrames = sound?.duration === undefined ? undefined : Math.round(sound.duration * fps);
  if (soundFrames !== undefined && declaredFrames !== undefined && soundFrames !== declaredFrames) {
    throw Error('音效表时长与时间线总帧数不符。');
  }
  const lastEnd = declaredFrames ?? soundFrames ?? Math.max(shots.at(-1)!.endFrame, visualShots?.at(-1)?.endFrame ?? 0);
  const audioEnd = Math.min(lastEnd / fps, sound?.duration ?? Infinity);
  checkSpans(shots, lastEnd, '配音段');
  if (visualShots) checkSpans(visualShots, lastEnd, '画面段');
  const frames: ReviewFrame[] = [];
  const foleyChecks = new Map<string, {
    id: string; label: string; contactFrame: number; first: number; offsetMs: number; deltaMs: number; matched: boolean;
    stop?: FoleyStop;
  }>();
  const checkFoley = (refs: Action['foley'], contactFrame: number, label: string) => {
    for (const { id, offsetMs, stopBeforeVisualId } of refs ?? []) {
      if (!sound) throw Error('动作已绑定拟音，请提供 --sound-plan。');
      if (foleyChecks.has(id)) throw Error('拟音事件重复绑定 ' + id);
      const event = sound.effects.get(id);
      if (!event) throw Error(label + ' 找不到拟音事件 ' + id);
      if (event.first === undefined) throw Error(id + ' 缺少实测有效起声时间 first，不能用排程代替。');
      const expected = contactFrame / fps + offsetMs / 1000;
      if (expected < 0 || expected >= audioEnd || event.first >= audioEnd) throw Error(id + ' 计划或实测起声越出全片。');
      const delta = event.first - expected;
      let stop: FoleyStop | undefined;
      if (stopBeforeVisualId !== undefined) {
        const cutFrame = visualShots?.find(s => s.id === stopBeforeVisualId)?.startFrame;
        if (cutFrame === undefined) throw Error(id + ' 在 visualShots 找不到收声切点 ' + stopBeforeVisualId);
        const cutTime = cutFrame / fps;
        if (cutTime <= expected) throw Error(id + ' 收声切点须晚于计划起声。');
        const { last } = event;
        if (typeof last !== 'number' || !Number.isFinite(last)) throw Error(id + ' 须提供实测最后有效样本时间 last，不能用排程 end 代替。');
        if (last < event.first || last >= audioEnd) throw Error(id + ' 的 last 早于实测起声或越出全片。');
        // The last active sample is inclusive. Compare before rounding, without the onset tolerance.
        stop = { visualId: stopBeforeVisualId, cutFrame, last,
          deltaMs: Number(((last - cutTime) * 1000).toFixed(3)) || 0, matched: last < cutTime };
        frames.push({ frame: cutFrame - 1, purpose: id + ' · 收声切点前一帧' },
          { frame: cutFrame, purpose: id + ' · 收声切点首帧' });
      }
      foleyChecks.set(id, { id, label, contactFrame, first: event.first, offsetMs,
        deltaMs: Number((delta * 1000).toFixed(3)) || 0, ...(stop && { stop }),
        matched: Math.abs(delta * fps) <= 0.5 + 1e-7 && (!stop || stop.matched) });
    }
  };
  const checks = actions.parse(plan).map(a => {
    const shot = shots.find(s => s.id === a.id);
    if (!shot) throw Error('时间线缺少镜号 ' + a.id);
    // A gesture can start inside the preceding shot while contact is on time.
    const observed = a.firstFrameShotId ? shots.find(s => s.id === a.firstFrameShotId) : shot;
    if (!observed) throw Error('时间线找不到 firstFrameShotId 指定的配音段 ' + a.firstFrameShotId);
    const { startFrame, endFrame } = shot;
    const { time: tokenTime } = wordTime(shot, a);
    const target = displayFrame(tokenTime + a.offsetMs / 1000, fps);
    const runs = a.art ? imageRuns(shot, parts.find(p => p.id === a.id), fps) : [];
    // A visual cut can precede the narration segment that contains the trigger word.
    const visual = a.visualId ? visualShots?.find(s => s.id === a.visualId) : undefined;
    const first = a.visualId ? visual?.startFrame :
      a.firstFrame ?? runs.find((r, i) =>
        r.art === a.art && (!a.returnFrom || runs[i - 1]?.art === a.returnFrom)
      )?.frame;
    const label = a.id + ' ' + a.result;
    if (first === undefined && a.visualId) throw Error(label + ' 在 visualShots 找不到画面段 ' + a.visualId);
    if (first === undefined) throw Error(label + ' 未使用指定结果图 ' + a.art);
    if (tokenTime * fps < startFrame - 1e-7 || !inShot(displayFrame(tokenTime, fps), shot) || !inShot(target, shot)) {
      throw Error(label + ' 词位或计划帧越出本镜。');
    }
    if (!a.visualId && !inShot(first, observed)) {
      throw Error(label + ' 实测首帧越出配音段 ' + observed.id + '。');
    }
    const sample = (n: number, reason: string, acrossCut = false) => {
      if (n < 0 || n >= lastEnd) return;
      if (acrossCut || a.visualId || observed !== shot || inShot(n, shot)) {
        frames.push({ frame: n, purpose: label + ' · ' + reason });
      }
    };
    sample(startFrame, '段首');
    if (observed !== shot) {
      const cut = first < startFrame ? startFrame : endFrame;
      sample(cut - 1, '跨段前一帧');
      sample(cut, '跨段首帧');
    }
    if (target > startFrame) sample(Math.floor((startFrame + target - 1) / 2), '铺垫中段');
    for (const run of runs) if (run.frame > startFrame && run.frame < target) sample(run.frame, '铺垫换图或变焦');
    sample(target - 1, '计划前一帧');
    sample(target, '计划入画');
    sample(first - 1, '首现前一帧', true);
    sample(first, '首次出现');
    sample(first + 1, '首现后一帧');
    let holdCheck;
    if (a.holdThrough && visual) {
      // The entry offset never moves the spoken word through which the picture must remain.
      const { startTime, time } = wordTime(shot, a.holdThrough);
      const tokenStartFrame = displayFrame(startTime, fps), targetFrame = displayFrame(time, fps);
      if (startTime * fps < startFrame - 1e-7 || targetFrame >= endFrame) {
        throw Error(label + ' 的 holdThrough 词位越出本镜。');
      }
      if (targetFrame < target) throw Error(label + ' 的 holdThrough 早于计划入画帧。');
      holdCheck = { tokenStartFrame, targetFrame, startFrame: visual.startFrame, endFrame: visual.endFrame,
        matched: visual.startFrame <= targetFrame && targetFrame < visual.endFrame };
      if (targetFrame - target > 1) sample(Math.floor((target + targetFrame) / 2), '计划入画到目标字之间的画面');
      sample(tokenStartFrame, '「' + a.holdThrough.token + '」首字起音');
      sample(targetFrame, '应保留画面的目标字');
      sample(visual.endFrame - 1, '画面段末帧');
      sample(visual.endFrame, '画面段结束后首帧');
    }
    checkFoley(a.foley, first, label);
    // A repeated action can continue across narration segments and cuts.
    let previous = first;
    let fromLabel = a.result;
    const followThroughIntervals = [];
    for (const stage of a.followThrough ?? []) {
      if (stage.frame <= previous) throw Error(label + ' 的 followThrough 须在实测首帧后严格递增。');
      if (stage.frame >= lastEnd) throw Error(label + ' 的 followThrough 帧号越界。');
      const gap = stage.frame - previous;
      followThroughIntervals.push({
        fromLabel, toLabel: stage.label, fromFrame: previous, toFrame: stage.frame, frames: gap, seconds: gap / fps,
        ...(stage.expectedFrames !== undefined && {
          expectedFrames: stage.expectedFrames, deltaFrames: gap - stage.expectedFrames,
        }),
      });
      if (stage.reviewAllFrames) {
        // Include the last held pose and the first frame after contact, even across a cut.
        frames.push({ startFrame: Math.max(0, previous - 1), endFrame: Math.min(lastEnd, stage.frame + 2),
          purpose: label + ' · ' + fromLabel + '到' + stage.label + '逐帧检查' });
      }
      if (gap > 1) sample(previous + Math.floor(gap / 2), stage.label + '前的中点', true);
      sample(stage.frame - 1, stage.label + '前一帧', true);
      sample(stage.frame, stage.label, true);
      sample(stage.frame + 1, stage.label + '后一帧', true);
      checkFoley(stage.foley, stage.frame, label + ' · ' + stage.label);
      previous = stage.frame;
      fromLabel = stage.label;
    }
    const check = { ...a, tokenTime, targetFrame: target, firstFrame: first, deltaFrames: first - target,
      ...(holdCheck && { holdCheck }),
      ...(a.followThrough && { followThroughIntervals }) };
    if (!a.progress) return check;
    if (a.progress.at(-1)!.frame !== first) throw Error(label + ' 的 progress 末帧须与实测首帧一致。');
    const progressIntervals = [];
    for (const [i, stage] of a.progress.entries()) {
      if (stage.frame >= lastEnd || (!a.visualId && !inShot(stage.frame, observed))) throw Error(label + ' 的 progress 帧号越界。');
      const prev = a.progress[i - 1];
      if (prev) {
        const gap = stage.frame - prev.frame;
        if (gap <= 0) throw Error(label + ' 的 progress 帧号须严格递增。');
        progressIntervals.push({ fromFrame: prev.frame, toFrame: stage.frame, frames: gap, seconds: gap / fps });
        if (gap > 1) sample(prev.frame + Math.floor(gap / 2), '「' + prev.label + '」到「' + stage.label + '」的中点');
      }
      sample(stage.frame, stage.label);
    }
    return { ...check, progressIntervals };
  });
  if (sound && !foleyChecks.size) throw Error('提供了音效表但没有绑定拟音。仅查复用请用 --list-reuse。');
  const audio = [...foleyChecks.values()];
  const cutConflicts = parts.flatMap(p => (p.cuts ?? []).flatMap(c => {
    const atFrame = displayFrame(c.at, fps);
    return c.frame !== undefined && c.frame !== atFrame ? [{ id: p.id, art: c.art, declaredFrame: c.frame, atFrame }] : [];
  }));
  // The second character should still be waiting between two distinct spoken cues.
  const previousCue = new Map<string, (typeof checks)[number]>();
  for (const cue of checks.toSorted((a, b) => a.targetFrame - b.targetFrame)) {
    const previous = previousCue.get(cue.id);
    if (previous && cue.targetFrame - previous.targetFrame > 1) {
      frames.push({ frame: Math.floor((previous.targetFrame + cue.targetFrame) / 2),
        purpose: cue.id + ' · 核对「' + previous.result + '」与「' + cue.result + '」之间的状态' });
    }
    previousCue.set(cue.id, cue);
  }
  const holds = heldCuts(parts, fps, checks);
  for (const { id, startFrame, firstChangeFrame, listed } of holds) {
    if (listed || startFrame >= lastEnd) continue;
    frames.push({ frame: startFrame, purpose: id + ' · 段首沿用上镜' });
    if (firstChangeFrame === null) continue;
    for (const n of [firstChangeFrame - 1, firstChangeFrame, firstChangeFrame + 1]) {
      if (n < lastEnd) frames.push({ frame: n, purpose: id + ' · 待核首次换图' });
    }
  }
  const timingMatched = !cutConflicts.length && checks.every(c => c.deltaFrames === 0 && c.holdCheck?.matched !== false &&
    !c.followThroughIntervals?.some(i => i.deltaFrames !== undefined && i.deltaFrames !== 0)) && audio.every(c => c.matched);
  return { fps, timingMatched, visualReview: 'required', checks, frames, heldCuts: holds, cutConflicts,
    ...(sound && {
      foleyChecks: audio,
      unboundFoley: [...sound.effects.values()].filter(e => !foleyChecks.has(e.id))
        .map(({ id, first }) => ({ id, first: first ?? null })),
      sourceReuse: sound.sourceReuse, listeningReview: 'required',
    }) };
}

const usage = `npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-action-timing.ts 时间线.json 动作.json [画面清单.json] [--sound-plan 音效表.json]
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-action-timing.ts --list-reuse 音效表.json [--layers 分层清单.json] [--aliases 别名表.json] [--ambience 环境声表.json]
动作数组示例 [{"id":"22B","token":"捂着","result":"昴捂眼","art":"22B"}]
id 是触发词所在配音段。逐字时码用 words[{char,t}] 或 chars[{char,start}]，单位为全片绝对秒。
画面与旁白分段不同时，结果随画面切入可用 visualId 查时间线 visualShots 的独立镜号和全片起始帧。
需保持同一画面到某个字时，在含 visualId 的动作里加 holdThrough，如 {"token":"无关联"}。只查同一配音段内的词，默认取末字起音，可指定 occurrence 和 charIndex。入画的 offsetMs 不移动这个词。
checks[].holdCheck 核对目标帧是否落在画面段 [startFrame,endFrame) 内，漏掉目标帧会使 timingMatched 为 false。
同图裁切或局部动效用 firstFrame 和 basis 代替 art。重复词用从 1 起的 occurrence，词内按从 0 起的 charIndex 定位。
起手与接触各有触发词时分列。只有实测 firstFrame 跨配音段时才加 firstFrameShotId，id 仍指触发词所在段。
firstFrame 和 progress 均须在指定段内。脚本按输入帧号计算差值，实际首帧须看成片确认。
渐变动作可加 progress[{frame,label}]，按全片帧号递增记录起点、中间状态和结果。末帧须与实测首帧一致。
报告列出相邻阶段的帧差和秒数，并请求抽取各阶段和中点。动作是否连贯仍须看成片。
followThrough[{frame,label}] 只记录首现之后的落点，可跨镜。范围依次取时间线或画面清单的 frames、音效表的 duration（秒）、最后一段末界。
followThroughIntervals 列出实测间隔。后续拍可用 expectedFrames 指定与上一拍的计划帧差。
短动作在后一拍填 reviewAllFrames:true，可连续抽取上一拍前一帧至本拍后一帧。超出全片的部分自动截去。
动作及后续落点可分别加 foley:[{"id":"F1"}]。--sound-plan 读取 fps 和 events 中 track 为 effects 的实测 first（全片秒）。
unboundFoley 列出未绑定的拟音，缺实测起声时 first 为 null。未绑定项不影响 timingMatched 和退出码。
脚本只查绑定范围和时序。即使清单为空，也要另记逐项听审情况。
相对画面有意错开的声音在绑定内写 offsetMs 和 basis。起声偏差超过半帧报差异。--list-reuse 音效表.json 单独列出复用素材供听审。
切镜时须收声的拟音可写 foley:[{"id":"F12-2","stopBeforeVisualId":"13"}]。该事件实测最后有效样本 last（全片秒）须早于 visualShots 中指定画面段的首帧。
foleyChecks[].stop 给出切点帧号和收声差值 deltaMs（负数为早）。收声不套用起声容差。未指定收声切点的拟音只核起声。
--layers 可重复传入。别名表把已核实的别名映射到同源素材编号。--ambience 按素材统计 ambience.byMaterial，合并所有环境声排程后报 ambience.overall.percent 和 ambience.overall.longestRun。听感另核。
段首沿用上镜时核 heldCuts 的首次换图。切点另有 frame 时需与 at 相符，差异见 cutConflicts。
仅回切时用 returnFrom 指定前一幅图。动作有意错开词位时预填 offsetMs 和 basis。计划帧须在触发词所在配音段内。
输出可直接交给 extract-review-frames.ts。checks[].deltaFrames 为实测首帧减目标帧，负数为早，正数为晚。
followThroughIntervals[].deltaFrames 为实测间隔减计划帧差。差异返回 2，输入错误返回 1。`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: {
      help: { type: 'boolean' }, 'sound-plan': { type: 'string' }, 'list-reuse': { type: 'string' },
      aliases: { type: 'string' }, layers: { type: 'string', multiple: true }, ambience: { type: 'string' },
    } });
    const sound = values['sound-plan'];
    const reuse = values['list-reuse'];
    if (values.help) console.log(usage);
    else if (reuse !== undefined) {
      if (positionals.length || sound !== undefined) throw Error(usage);
      const json = async (file: string) => JSON.parse(await readFile(file, 'utf8'));
      const report = summarizeFoleySources(await json(reuse), {
        layers: await Promise.all((values.layers ?? []).map(json)),
        aliases: values.aliases === undefined ? undefined : await json(values.aliases),
        ambience: values.ambience === undefined ? undefined : await json(values.ambience),
      });
      console.log(JSON.stringify(report, null, 2));
    } else {
      if (values.aliases !== undefined || values.layers || values.ambience !== undefined ||
          positionals.length < 2 || positionals.length > 3) throw Error(usage);
      const paths = sound === undefined ? positionals : [...positionals, sound];
      const files = await Promise.all(paths.map(file => readFile(file)));
      const inputs = files.map((bytes, i) => ({ file: paths[i], sha256: createHash('sha256').update(bytes).digest('hex') }));
      const data = files.map(bytes => JSON.parse(bytes.toString('utf8')));
      const soundPlan = sound === undefined ? undefined : data.pop();
      const report = checkActionTiming(data[0], data[1], data[2], soundPlan);
      console.log(JSON.stringify({ inputs, ...report }, null, 2));
      if (!report.timingMatched) process.exitCode = 2;
    }
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  }
}
