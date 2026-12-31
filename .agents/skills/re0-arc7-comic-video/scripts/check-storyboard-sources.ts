import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { z } from 'zod';
import { verifyHandGeometry, type HandEntry } from './check-hand-poses.js';
export const textHash = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
type ObjectValue = Record<string, any>;

// Event references belong to the main shots. The cuts follow the actual page order.
export function storyboardFrames(board: ObjectValue, version: 'previous' | 'current' = 'current'): ObjectValue[] {
  if (!Array.isArray(board?.shots) || !board.shots.length) throw Error(`${version} storyboard requires shots`);
  const ids = new Set<string>();
  return board.shots.flatMap((shot: ObjectValue) => {
    const extra = shot?.additionalFrames ?? [];
    if (!Array.isArray(extra)) throw Error(`Invalid additionalFrames in ${version} shot ${shot.id}`);
    const before: ObjectValue[] = [], after: ObjectValue[] = [];
    for (const item of extra) {
      if (item?.position === 'before') before.push(item);
      else if (item?.position == null || item.position === 'after') after.push(item);
      else throw Error(`Invalid additionalFrames position in ${version} shot ${shot.id}: ${item.position}`);
    }
    // Older boards store the final landing pose separately from additionalFrames.
    const landing = shot?.landing;
    if (landing && typeof landing === 'object' && ('art' in landing || 'image' in landing)) {
      after.push(landing);
    }
    return [...before, shot, ...after].map((frame: ObjectValue) => {
      if (typeof frame?.id !== 'string' || !frame.id.trim()) throw Error(`${version} storyboard requires nonempty shot IDs`);
      if (ids.has(frame.id)) throw Error(`Duplicate shot ID in ${version} storyboard: ${frame.id}`);
      ids.add(frame.id);
      return {
        ...frame,
        art: frame.art ?? frame.image,
        artSha256: frame.artSha256 ?? frame.imageSha256,
        narration: frame.narration ?? frame.page?.voice,
        transition: frame.transition ?? frame.cue ?? frame.page?.cut,
      };
    });
  });
}

const label = z.string().trim().min(1);
const tracks = z.array(z.strictObject({
  key: label, from: label, to: label, compareVisible: z.boolean().optional(), expectedValue: label.optional(),
  visibleAt: z.array(label).nonempty().optional(),
})).nonempty();
const state = z.preprocess(value => typeof value === 'string' ? { value } : value,
  z.strictObject({ value: label, reason: label.optional(), hiddenBy: label.optional() }));
type ReportIssue = (scope: string, message: string) => void;

// Track only the declared intervals. A close-up can hide an actor without changing their location.
function checkContinuity(declarations: unknown, frames: ObjectValue[], fail: ReportIssue) {
  const review: Array<{ key: string; from: string; to: string; reason: string }> = [];
  const plan = tracks.safeParse(declarations);
  if (!plan.success) {
    fail('visualDesign.continuityTracks', '请逐项指定 key、from 和 to。可选 compareVisible 须为布尔值，expectedValue 须为非空文本，visibleAt 须为非空镜号数组。');
    return review;
  }
  const indices = new Map(frames.map((f, i) => [f.id, i]));
  for (const { key, from, to, compareVisible, expectedValue, visibleAt = [] } of plan.data) {
    const start = indices.get(from), end = indices.get(to);
    if (start === undefined || end === undefined || end < start) {
      fail('continuity:' + key, `请核对起止镜号和顺序（${from} → ${to}）。`);
      continue;
    }
    const required = new Set(visibleAt);
    for (const id of required) {
      const i = indices.get(id);
      if (i === undefined || i < start || i > end) fail('continuity:' + key, `visibleAt 中的 ${id} 不在 ${from} → ${to} 区间内。`);
    }
    let previous: string | undefined, lastVisible: string | undefined;
    for (let i = start; i <= end; i++) {
      const { id, sourceState } = frames[i];
      const scope = `shot:${id}:sourceState.${key}`;
      const item = state.safeParse(sourceState?.[key]);
      if (!item.success) {
        fail(scope, '缺少有效状态。出画时保留 value 并用 hiddenBy 记录遮挡或裁切。');
        previous = lastVisible = undefined;
        continue;
      }
      const { value, hiddenBy, reason } = item.data;
      if (hiddenBy && required.has(id)) fail(scope, `visibleAt 指定本幅须看见「${key}」，不能用 hiddenBy 藏到画外。请复核构图。`);
      if (expectedValue !== undefined && value !== expectedValue) {
        fail(scope, `第 ${from} 至 ${to} 镜须保持「${expectedValue}」，本幅记为「${value}」。请核原文和区间终点。`);
      }
      if (expectedValue === undefined && previous !== undefined && value !== previous) {
        if (!reason) fail(scope, `状态从「${previous}」变为「${value}」，缺少变化原因 reason。`);
        else review.push({ key, from: frames[i - 1].id, to: id, reason });
      }
      if (!hiddenBy) {
        if (lastVisible && lastVisible !== frames[i - 1]?.id) {
          review.push({ key, from: lastVisible, to: id, reason: '重新入画，复看上次可见的位置和状态' });
        } else if (compareVisible && lastVisible && previous === value) {
          review.push({ key, from: lastVisible, to: id, reason: '状态延续，对照前镜末幅和本镜起幅的接点与遮挡' });
        }
        lastVisible = id;
      }
      previous = value;
    }
  }
  return review;
}

// A local repair can change a prop without changing the approved grip. Compare
// the declarations too, so editing all values and the constraint together fails.
function checkPreservedTracks(
  keys: string[], prior: ObjectValue, before: ObjectValue[], board: ObjectValue, after: ObjectValue[], fail: ReportIssue,
) {
  const oldTracks = tracks.safeParse(prior.visualDesign?.continuityTracks).data ?? [];
  const newTracks = tracks.safeParse(board.visualDesign?.continuityTracks).data ?? [];
  const indices = new Map(after.map((f, i) => [f.id, i]));
  const review: Array<{ key: string; from: string; to: string; expectedValue: string; frameIds: string[] }> = [];
  for (const key of new Set(keys)) {
    const scope = 'preserve:' + key;
    const selected = oldTracks.filter(t => t.key === key);
    if (!selected.length) {
      fail(scope, '上版缺少有效的固定区间。请核字段名及各段 expectedValue。');
      continue;
    }
    let validPrior = true;
    checkContinuity(selected, before, (where, message) => {
      validPrior = false;
      fail(scope, `上版 ${where} ${message}`);
    });
    if (!validPrior) continue;
    for (const { from, to, expectedValue } of selected) {
      if (!expectedValue) {
        fail(scope, `上版 ${from} → ${to} 未设置 expectedValue，不能作为固定区间。`);
        continue;
      }
      const start = indices.get(from), end = indices.get(to);
      if (start === undefined || end === undefined || end < start ||
          !newTracks.some(t => t.key === key && t.from === from && t.to === to && t.expectedValue === expectedValue)) {
        fail(scope, `须保留上版 ${from} → ${to} 的「${expectedValue}」及起止镜号。`);
        continue;
      }
      const old = before.slice(before.findIndex(f => f.id === from), before.findIndex(f => f.id === to) + 1);
      const frameIds = after.slice(start, end + 1).map(f => f.id);
      const oldIds = new Set(old.map(f => f.id));
      if (!isDeepStrictEqual(frameIds.filter(id => oldIds.has(id)), [...oldIds])) {
        fail(scope, `上版 ${from} → ${to} 内有画幅被删或调序，请核保留范围。`);
      }
      review.push({ key, from, to, expectedValue, frameIds });
    }
  }
  return review;
}

// Readback, dialogue hints and revision comparisons must agree on the next spoken line.
export function spokenFrames(frames: ObjectValue[]) {
  return frames.filter((frame): frame is ObjectValue & { id: string; narration: string } =>
    typeof frame.narration === 'string' && !!frame.narration.trim());
}

function spokenLine({ id, narration }: { id: string; narration: string }) {
  return { id, narration };
}

// A following line may be an answer, a deliberate evasion or a change of scene.
function dialogueReview(frames: ObjectValue[]) {
  return spokenFrames(frames).flatMap((shot, index, spoken) => {
    const { narration } = shot;
    const reasons: string[] = [];
    if (/[?？][\s\S]*[\p{L}\p{N}]/u.test(narration)) reasons.push('问句后还有正文');
    if (/[」”][\s\S]*[「“]/u.test(narration)) reasons.push('同镜多段引语');
    const next = /[?？][\s\p{P}]*$/u.test(narration) ? spoken[index + 1] : undefined;
    if (next) reasons.push('镜尾提问，连读下一段口播');
    if (!reasons.length) return [];
    return [{
      id: shot.id, reasons, narration, frameDescription: shot.frameDescription,
      transition: shot.transition ?? null,
      ...(next && { nextSpoken: spokenLine(next) }),
    }];
  });
}

export type DialogueStyleHint = {
  id: string;
  codes: Array<'telegraph-summary' | 'translationese' | 'stage-readout' | 'narrator-monologue-streak'>;
  reasons: string[];
  narration: string;
};

// Flag robotic summary prose, stiff translationese, redundant stage readouts and long quote-free walls.
export function lintDialogueStyle(frames: ObjectValue[]): DialogueStyleHint[] {
  const spoken = spokenFrames(frames);
  const hints = new Map<string, DialogueStyleHint>();
  const record = (
    shot: { id: string; narration: string },
    code: DialogueStyleHint['codes'][number],
    reason: string,
  ) => {
    const existing = hints.get(shot.id);
    if (existing) {
      if (!existing.codes.includes(code)) existing.codes.push(code);
      if (!existing.reasons.includes(reason)) existing.reasons.push(reason);
    } else {
      hints.set(shot.id, { id: shot.id, codes: [code], reasons: [reason], narration: shot.narration });
    }
  };

  let streak: Array<{ id: string; narration: string }> = [];
  for (const shot of spoken) {
    const text = shot.narration.trim();
    if (/^R\s*E\s*(?:0|零)[，,\s]*帝国篇原著解说/iu.test(text)) continue;

    const hasQuote = /[「“][^」”]+[」”]/u.test(text);
    const unquoted = text.replace(/[「“][^」”]*[」”]/gu, ' ').trim();
    const endedWithPeriod = (unquoted.match(/。/gu) ?? []).length;
    if (endedWithPeriod >= 4) {
      record(shot, 'telegraph-summary', '单镜旁白连排 4 句以上句号短句，像梗概说明书；请合并铺垫并用因果或悬念收句');
    }
    if (/如果[^，。！？；「」“”]{1,20}的话/u.test(text)) {
      record(shot, 'translationese', '含「如果……的话」书面翻译腔，口播宜直说条件或省去「的话」');
    }
    if (/进行(?:了)?(?:攻击|审问|追问|战斗|确认|反击|思考|判断|观察|讨论|说明|解释|回答|躲避|防御|对话|交涉)/u.test(text)) {
      record(shot, 'translationese', '含「进行+动词」公文腔，请换直接动作词');
    }
    if (/被[^，。！？；]{1,12}所[\p{Script=Han}]{2}/u.test(text)) {
      record(shot, 'translationese', '含「被……所……」欧化被动，宜改主动句');
    }
    if (/毫无疑问|换句话说|总而言之|不言而喻|显而易见/u.test(unquoted)) {
      record(shot, 'translationese', '旁白含说明书式套话，请直接讲人物处境、判断或冲突');
    }
    if (/(?:^|[。；])\s*[\p{Script=Han}]{1,6}(?:站在原地|走了过来|走上前去|转过身去|抬起了?手|放下了?手|看向了?前方|把目光投向)/u.test(unquoted)) {
      record(shot, 'stage-readout', '旁白在直白复述画面已见的站位或抬手转身，请改讲利害、算计或情绪反差');
    }

    if (!hasQuote) {
      streak.push(shot);
      if (streak.length === 5) {
        const ids = streak.map(s => s.id).join('–');
        record(shot, 'narrator-monologue-streak', `第 ${ids} 镜连续 5 镜以上纯旁白无角色原话，请核对冲突处是否应还原角色短促原话`);
      }
    } else {
      streak = [];
    }
  }
  return [...hints.values()];
}

const highlightPlanSchema = z.array(z.strictObject({
  id: label,
  character: label,
  setupShotId: label,
  climaxShotId: label,
  aftermathShotId: label.optional(),
  cameraContrast: label,
  impactMoment: label,
  audioPunctuation: label,
})).nonempty();

function checkHighlights(declarations: unknown, frames: ObjectValue[], fail: ReportIssue) {
  const parsed = highlightPlanSchema.safeParse(declarations);
  if (!parsed.success) {
    fail('visualDesign.highlights', '请为每处角色高光填齐 id、character、setupShotId、climaxShotId、cameraContrast、impactMoment 和 audioPunctuation（可选 aftermathShotId）。');
    return [];
  }
  const indices = new Map(frames.map((f, i) => [f.id, i]));
  const verified: Array<{ id: string; character: string; chain: string[]; cameraContrast: string }> = [];
  for (const h of parsed.data) {
    const scope = `highlight:${h.id}`;
    const setupIdx = indices.get(h.setupShotId);
    const climaxIdx = indices.get(h.climaxShotId);
    const aftermathIdx = h.aftermathShotId === undefined ? undefined : indices.get(h.aftermathShotId);
    if (setupIdx === undefined || climaxIdx === undefined || (h.aftermathShotId !== undefined && aftermathIdx === undefined)) {
      fail(scope, `高光镜号不存在（setup=${h.setupShotId}, climax=${h.climaxShotId}${h.aftermathShotId ? `, aftermath=${h.aftermathShotId}` : ''}）。`);
      continue;
    }
    if (setupIdx >= climaxIdx) {
      fail(scope, `蓄势镜 ${h.setupShotId} 须排在高光极点镜 ${h.climaxShotId} 之前，禁止单镜平铺直叙。`);
      continue;
    }
    if (aftermathIdx !== undefined && climaxIdx >= aftermathIdx) {
      fail(scope, `余波镜 ${h.aftermathShotId} 须排在高光极点镜 ${h.climaxShotId} 之后。`);
      continue;
    }
    const climax = frames[climaxIdx]!;
    const desc = typeof climax.frameDescription === 'string' ? climax.frameDescription : '';
    if (/(?:轻推|缓推|微推|轻轻推进|缓慢推近|平稳横移)/u.test(desc) &&
        !/(?:急推|快推|仰拍|俯拍|极近|特写|震|切|迸|炸|斩|劈|踢|踏|扑|冲|掀)/u.test(desc)) {
      fail(scope, `第 ${h.climaxShotId} 镜为高光极点镜，frameDescription 仅写慢推/微移，须改成破局极点动作、受力与反差机位。`);
    }
    const unquoted = String(climax.narration ?? '').replace(/[「“][^」”]*[」”]/gu, '');
    const narratorChars = [...unquoted.replace(/[^\p{Script=Han}\p{L}\p{N}]/gu, '')].length;
    if (narratorChars > 48) {
      fail(scope, `第 ${h.climaxShotId} 镜高光极点处解释性旁白达 ${narratorChars} 字（上限 48 字），请把前因前移至蓄势镜 ${h.setupShotId}，高光拍只留短促台词或重音留白。`);
    }
    verified.push({
      id: h.id,
      character: h.character,
      chain: h.aftermathShotId ? [h.setupShotId, h.climaxShotId, h.aftermathShotId] : [h.setupShotId, h.climaxShotId],
      cameraContrast: h.cameraContrast,
    });
  }
  return verified;
}

function checkEmbeddedHands(declarations: unknown, frames: ObjectValue[], fail: ReportIssue) {
  if (!Array.isArray(declarations) || !declarations.length) {
    fail('visualDesign.handChecks', 'visualDesign.handChecks 须为非空手部核验数组。');
    return 0;
  }
  const shotIds = new Set(frames.map(f => f.id));
  const seenPerSide = new Map<string, number>();
  for (const raw of declarations) {
    let issues;
    try {
      issues = verifyHandGeometry(raw as HandEntry);
    } catch (error) {
      fail('visualDesign.handChecks', error instanceof Error ? error.message : String(error));
      continue;
    }
    const entry = raw as Record<string, any>;
    if (!shotIds.has(entry.shotId)) {
      fail(`hand:${entry.shotId}`, `visualDesign.handChecks 引用的镜号 ${entry.shotId} 不在分镜中。`);
    }
    const sideKey = `${entry.shotId}::${entry.character}::${entry.side}`;
    const count = (seenPerSide.get(sideKey) ?? 0) + 1;
    seenPerSide.set(sideKey, count);
    if (count === 2 && !entry.multiArm) {
      fail(`hand:${entry.shotId}`, `第 ${entry.shotId} 镜 ${entry.character}同幅登记了两只${entry.side === 'left' ? '左手' : '右手'}。`);
    }
    for (const issue of issues) fail(`hand:${issue.shotId}`, issue.message);
  }
  return declarations.length;
}

// An intervening silent drawing is not the setup for the next spoken line.
function narrationReview(before: ObjectValue[], after: ObjectValue[]) {
  const previous = spokenFrames(before).map(spokenLine), current = spokenFrames(after).map(spokenLine);
  function passages(lines: typeof current, other: typeof current) {
    const indices = new Map(other.map((line, i) => [line.id, i]));
    const groups: (typeof current)[] = [];
    let last = -2;
    for (const [i, line] of lines.entries()) {
      const j = indices.get(line.id);
      // Compare both neighbors too, including the new join where a line disappeared.
      if (j !== undefined && [-1, 0, 1].every(offset => isDeepStrictEqual(lines[i + offset], other[j + offset]))) continue;
      if (i !== last + 1) groups.push([]);
      groups.at(-1)!.push(line);
      last = i;
    }
    return groups;
  }
  return { previous: passages(previous, current), current: passages(current, previous) };
}

// A shot owns its outgoing transition. Compare by ID so inserted shots don't shift every later cut.
async function compareTransitions(
  file: string, board: ObjectValue, previousFile: string, shots: ObjectValue[], preserve: string[], fail: ReportIssue,
) {
  const prior = JSON.parse(await readFile(previousFile, 'utf8'));
  if (prior?.episode && board.episode && prior.episode !== board.episode) throw Error('Cannot compare different episodes');
  const before = storyboardFrames(prior, 'previous');
  const indices = new Map(before.map((s, i) => [s.id, i]));
  const digests = new Map<string, string | undefined>();
  async function digest(json: string, shot: ObjectValue) {
    const declared = typeof shot.artSha256 === 'string' && /^[a-f0-9]{64}$/.test(shot.artSha256) ? shot.artSha256 : undefined;
    if (typeof shot.art !== 'string' || !shot.art.trim()) {
      return { hash: !shot.art && !shot.artSha256 ? null : declared, verified: false, mismatch: false };
    }
    const source = path.resolve(path.dirname(json), shot.art);
    if (!digests.has(source)) {
      try { digests.set(source, createHash('sha256').update(await readFile(source)).digest('hex')); }
      catch { digests.set(source, undefined); }
    }
    const actual = digests.get(source);
    const mismatch = !!actual && shot.artSha256 != null && actual !== declared;
    return { hash: actual ?? declared, verified: !!actual && !mismatch, mismatch };
  }
  // A settings update can leave outdated art under a new shot ID. Index the
  // prior artwork independently of the ID-based edit and cut comparison.
  const previousRevision = prior.visualDesign?.settingsRevision ?? null;
  const currentRevision = board.visualDesign?.settingsRevision ?? null;
  // Legacy boards sometimes swap the reference list without recording a revision.
  const changedReferences = ['characters', 'overrides', 'references'].filter(
    key => !isDeepStrictEqual(prior.visualDesign?.[key], board.visualDesign?.[key]),
  );
  const settingsChanged = !isDeepStrictEqual(previousRevision, currentRevision) || changedReferences.length > 0;
  const priorArt = new Map<string, string[]>();
  const matches: Array<{ id: string; previousIds: string[]; sha256: string }> = [];
  const unverified: { previous: string[]; current: string[] } = { previous: [], current: [] };
  const oldImages = new Map<string, Awaited<ReturnType<typeof digest>>>();
  for (const old of before) {
    const image = await digest(previousFile, old);
    oldImages.set(old.id, image);
    if (!image.verified || !image.hash) unverified.previous.push(old.id);
    else if (settingsChanged) priorArt.set(image.hash, [...(priorArt.get(image.hash) ?? []), old.id]);
  }
  const changes = new Map<string, string[]>();
  const replaced = new Map<string, string[]>(), currentArt = new Map<string, string>();
  for (const shot of shots) {
    const index = indices.get(shot.id);
    if (index === undefined) changes.set(shot.id, [`${shot.id} 新增`]);
    const current = await digest(file, shot);
    if (!current.verified || !current.hash) unverified.current.push(shot.id);
    else {
      currentArt.set(shot.id, current.hash);
      if (settingsChanged) {
        const previousIds = priorArt.get(current.hash);
        if (previousIds) matches.push({ id: shot.id, previousIds, sha256: current.hash });
      }
    }
    if (index === undefined) continue;
    const old = before[index], reasons: string[] = [];
    const priorImage = oldImages.get(old.id)!;
    if (priorImage.mismatch || current.mismatch) reasons.push(`${shot.id} 原画与记录的哈希不符`);
    const a = priorImage.hash, b = current.hash;
    if (a === undefined || b === undefined) reasons.push(`${shot.id} 原画未能比对`);
    else if (a !== b) {
      reasons.push(`${shot.id} 原画变化`);
      if (a && priorImage.verified && current.verified) replaced.set(a, [...(replaced.get(a) ?? []), shot.id]);
    } else if (a && priorImage.verified && current.verified && !isDeepStrictEqual(shot.scenePrompt, old.scenePrompt)) {
      reasons.push(`${shot.id} 绘图提示已改，仍沿用原画`);
    }
    if (shot.narration !== old.narration) reasons.push(`${shot.id} 旁白变化`);
    if (shot.frameDescription !== old.frameDescription || !isDeepStrictEqual(shot.camera, old.camera)) reasons.push(`${shot.id} 动作或运镜说明变化`);
    if (!isDeepStrictEqual(shot.sourceState, old.sourceState)) reasons.push(`${shot.id} 场景或人物状态记录变化`);
    changes.set(shot.id, [...new Set(reasons)]);
  }
  // A local redraw may leave the old picture in a distant cutaway, even under a new ID.
  for (const [id, hash] of currentArt) {
    const ids = replaced.get(hash);
    if (ids) changes.get(id)!.push(`${id} 仍用 ${ids.join('、')} 已换下的原画，核对是否应同步换图`);
  }
  const transitionReview = shots.flatMap((shot, i) => {
    const index = indices.get(shot.id), old = index === undefined ? undefined : before[index];
    const previousTo = index === undefined ? null : before[index + 1]?.id ?? null;
    const to = shots[i + 1]?.id ?? null;
    const reasons = [...(changes.get(shot.id) ?? []), ...(changes.get(to) ?? [])];
    if (old && previousTo !== to) reasons.push('后镜变化');
    if (i === 0 && index !== undefined && index !== 0) reasons.push('改为首镜');
    if (old && old.transition !== shot.transition) reasons.push('转场文字变化');
    return reasons.length ? [{
      from: shot.id, to, transition: shot.transition ?? null, previousTo, previousTransition: old?.transition ?? null, reasons,
    }] : [];
  });
  return {
    transitionReview,
    ...(preserve.length && { preservationReview: checkPreservedTracks(preserve, prior, before, board, shots, fail) }),
    artComparison: { previousVerified: before.length - unverified.previous.length, currentVerified: currentArt.size, unverified },
    narrationReview: narrationReview(before, shots),
    ...(settingsChanged && { reusedArtReview: {
      previousRevision, currentRevision, matches, unverified,
      ...(changedReferences.length > 0 && { changedReferences }),
    } }),
  };
}

export async function checkStoryboardSources(
  file: string,
  root = process.cwd(),
  previousFile?: string,
  preserve: string[] = [],
  options: { strictCraft?: boolean } = {},
) {
  if (preserve.length && !previousFile) throw Error('--preserve requires --previous');
  if (preserve.some(key => !key.trim())) throw Error('--preserve requires a nonempty key');
  const issues: Array<{ scope: string; message: string }> = [];
  const fail = (scope: string, message: string) => { issues.push({ scope, message }); };
  const object = (v: unknown, scope: string): ObjectValue => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) { fail(scope, 'Expected object'); return {}; } return v;
  };
  const array = (v: unknown, scope: string): any[] => { if (!Array.isArray(v)) { fail(scope, 'Expected array'); return []; } return v; };
  const nonempty = (v: unknown): v is string => typeof v === 'string' && !!v.trim();
  const strings = (v: unknown, scope: string, required = false): string[] => {
    const a = array(v, scope); if (required && !a.length) fail(scope, 'Cannot be empty');
    if (a.some(x => !nonempty(x))) fail(scope, 'Expected nonempty strings'); return a.filter(nonempty);
  };
  const board = object(JSON.parse(await readFile(file, 'utf8')), 'storyboard');
  const mapping = object(board.sourceMapping, 'sourceMapping');
  const docs = array(mapping.documents, 'documents'); if (!docs.length) fail('documents', 'No source documents');
  if (!nonempty(board.source) || !/^[a-f0-9]{64}$/.test(board.sourceSha256 ?? '') || !docs.some(d => d && nonempty(d.file) && path.resolve(root, d.file) === path.resolve(root, board.source) && d.sha256 === board.sourceSha256)) fail('source', 'Primary source/version must match the document registry');
  const refs = new Set<string>(), docIds = new Set<string>();
  for (const raw of docs) {
    const d = object(raw, 'document'), scope = `document:${d.id}`;
    if (!nonempty(d.id) || d.id.includes('#') || docIds.has(d.id)) { fail(scope, 'Missing/duplicate/invalid document id'); continue; }
    docIds.add(d.id);
    if (!nonempty(d.file) || !/^[a-f0-9]{64}$/.test(d.sha256 ?? '')) { fail(scope, 'Source path and SHA-256 required'); continue; }
    let source: string;
    try { const bytes = await readFile(path.resolve(root, d.file)); source = bytes.toString('utf8'); if (createHash('sha256').update(bytes).digest('hex') !== d.sha256) fail(scope, 'Source version changed'); }
    catch { fail(scope, 'Source file missing/unreadable'); continue; }
    const anchors = array(d.anchors, scope + ':anchors'); if (!anchors.length) fail(scope, 'No anchors');
    for (const value of anchors) {
      const a = object(value, scope + ':anchor'), key = `${d.id}#${a.id}`;
      if (!nonempty(a.id) || a.id.includes('#') || refs.has(key)) { fail(scope, 'Missing/duplicate/invalid anchor id'); continue; }
      refs.add(key);
      if (!nonempty(a.quote) || !source.includes(a.quote)) fail(key, 'Anchor quote not found verbatim');
      if (a.lineRange !== undefined) {
        const r = a.lineRange, lines = source.split(/\r?\n/);
        if (!Array.isArray(r) || r.length !== 2 || !r.every(Number.isInteger) || r[0] < 1 || r[1] < r[0] || r[1] > lines.length) fail(key, 'Invalid line range');
        else if (!nonempty(a.quote) || !lines.slice(r[0] - 1, r[1]).join('\n').includes(a.quote)) fail(key, 'Quote outside declared line range');
      }
    }
  }
  const checkRefs = (value: unknown, scope: string) => {
    for (const ref of strings(value, scope, true)) if (!refs.has(ref)) fail(scope, `Unknown source reference: ${ref}`);
  };
  const states = array(mapping.states, 'states'), stateIds = new Set<string>();
  for (const value of states) {
    const s = object(value, 'state'), scope = `state:${s.id}`;
    if (!nonempty(s.id) || stateIds.has(s.id)) fail(scope, 'Missing/duplicate state id'); else stateIds.add(s.id);
    if (!nonempty(s.description)) fail(scope, 'Description required'); checkRefs(s.sourceRefs, scope);
  }
  const shots = array(board.shots, 'shots'), shotIds = new Set<string>();
  if (!shots.length) fail('shots', 'No shots');
  for (const value of shots) { const s = object(value, 'shot'); if (!nonempty(s.id) || shotIds.has(s.id)) fail('shots', 'Missing/duplicate shot id'); else shotIds.add(s.id); }
  const events = array(mapping.events, 'events'), eventMap = new Map<string, string[]>();
  if (!events.length) fail('events', 'No event chain');
  let previousFirst = -1;
  for (const value of events) {
    const e = object(value, 'event'), scope = `event:${e.id}`;
    if (!nonempty(e.id) || eventMap.has(e.id)) fail(scope, 'Missing/duplicate event id');
    if (!nonempty(e.summary)) fail(scope, 'Summary required'); checkRefs(e.sourceRefs, scope);
    const ids = strings(e.shotIds, scope + ':shotIds', true); eventMap.set(e.id, ids);
    for (const id of ids) if (!shotIds.has(id)) fail(scope, `Unknown shot: ${id}`);
    const first = Math.min(...ids.map(id => shots.findIndex(s => s?.id === id)).filter(i => i >= 0));
    if (Number.isFinite(first)) { if (first < previousFirst) fail(scope, 'Shot order contradicts declared event order'); previousFirst = first; }
  }
  for (const value of shots) {
    const s = object(value, 'shot'), scope = `shot:${s.id}`, r = object(s.sourceReview, scope + ':sourceReview');
    checkRefs(r.sourceRefs, scope); strings(r.mustKeep, scope + ':mustKeep', true); strings(r.forbiddenAdditions, scope + ':forbiddenAdditions');
    for (const id of strings(r.knowledge, scope + ':knowledge')) if (!stateIds.has(id)) fail(scope, `Unknown state: ${id}`);
    const eventIds = strings(r.eventIds, scope + ':eventIds', true);
    for (const id of eventIds) if (!eventMap.get(id)?.includes(s.id)) fail(scope, `Event does not map back to shot: ${id}`);
    for (const [id, members] of eventMap) if (members.includes(s.id) && !eventIds.includes(id)) fail(scope, `Missing reciprocal event: ${id}`);
    const visuals = array(r.visualRequirements, scope + ':visualRequirements'); if (!visuals.length) fail(scope, 'Visual requirements required');
    for (const value of visuals) {
      const v = object(value, scope + ':visual'); if (!nonempty(v.description)) fail(scope, 'Visual description required');
      if (!['explicit', 'staging', 'user-direction', 'continuity'].includes(v.basis)) fail(scope, 'Unknown visual basis');
      else if (v.basis === 'explicit') checkRefs(v.sourceRefs, scope + ':explicit-visual');
      else if (!nonempty(v.decisionReference)) fail(scope, 'Nonliteral staging needs a decision/reference');
    }
    if (r.status !== 'reviewed') fail(scope, 'Manual source review pending');
    for (const [field, checked] of [['narration', 'checkedNarrationSha256'], ['frameDescription', 'checkedFrameDescriptionSha256']]) {
      if (!nonempty(s[field]) || textHash(s[field]) !== r[checked]) fail(scope, `${field} is missing or changed since manual review`);
    }
  }
  const frames = shots.length && shotIds.size === shots.length ? storyboardFrames(board) : [];
  const tracked = board.visualDesign?.continuityTracks !== undefined && frames.length
    ? { continuityReview: checkContinuity(board.visualDesign.continuityTracks, frames, fail) } : {};
  const highlightsChecked = board.visualDesign?.highlights !== undefined && frames.length
    ? { highlightReview: checkHighlights(board.visualDesign.highlights, frames, fail) } : {};
  if (options.strictCraft && frames.length && board.visualDesign?.highlights === undefined) {
    fail('visualDesign.highlights', '送审前须在 visualDesign.highlights 声明至少一处角色高光三拍设计（蓄势镜 → 极点破局镜 → 余波与声画夺拍）。');
  }
  const handsChecked = board.visualDesign?.handChecks !== undefined && frames.length
    ? { handChecksVerified: checkEmbeddedHands(board.visualDesign.handChecks, frames, fail) } : {};
  const dialogueStyleReview = lintDialogueStyle(frames);
  if (options.strictCraft) {
    for (const hint of dialogueStyleReview) {
      if (!frames.find(f => f.id === hint.id)?.styleReviewed) {
        fail(`dialogueStyle:${hint.id}`, hint.reasons.join('；'));
      }
    }
  }
  const comparison: Partial<Awaited<ReturnType<typeof compareTransitions>>> =
    previousFile && frames.length ? await compareTransitions(file, board, previousFile, frames, preserve, fail) : {};
  return {
    valid: issues.length === 0, documentsChecked: docs.length, shotsChecked: shots.length,
    semanticReview: 'not-automated', issues, dialogueReview: dialogueReview(frames),
    ...(dialogueStyleReview.length > 0 && { dialogueStyleReview }),
    ...tracked, ...highlightsChecked, ...handsChecked, ...comparison,
  };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: {
      root: { type: 'string' }, previous: { type: 'string' }, preserve: { type: 'string', multiple: true },
      'strict-craft': { type: 'boolean' }, help: { type: 'boolean' },
    } });
    if (!process.argv[2] || values.help) console.log(`Usage: check-storyboard-sources.ts STORYBOARD [--root ROOT] [--previous PREVIOUS [--preserve KEY]...] [--strict-craft]
Checks source hashes, anchors, references and review bindings; does not judge fidelity or images.
dialogueReview 查主镜和有词子镜的问句、多段引语。镜尾问句有后文时，nextSpoken 给出下一段有声口播，跳过无词画面。提示不影响 valid。
dialogueStyleReview 自动筛查电报式四连句号梗概、翻译腔（如果……的话/进行+动词/被……所/毫无疑问）、看图报站位和连续 5 镜无角色原话。
可选 visualDesign.highlights 核角色高光三拍设计（蓄势镜 setupShotId → 极点镜 climaxShotId → 可选余波镜 aftermathShotId、机位反差与极点镜旁白不超 48 字）。
可选 visualDesign.handChecks 内联核对关键手势的解剖侧、伸向、掌背与拇指二维手性（独立提取局部裁切用 check-hand-poses.ts）。
加 --strict-craft 时，缺少 visualDesign.highlights 或存在未处理的 dialogueStyleReview 生硬句式均返回退出码 2。
先用 read-narration.ts 分镜.json [--lint] 连读全稿，再核回答、回避和话题转向。是否听得懂仍须人工判断。
可选 visualDesign.continuityTracks 按 key、from、to 检查逐镜 sourceState。continuityReview 列出状态变化及重新入画的复看镜号。
对需逐镜比对的状态设 compareVisible: true，状态相同的相邻可见画面也会列入复看。
有明确依据且区间内不得变化时，设 expectedValue 核对首幅、子镜和遮挡期间的记录。
可用 visibleAt 列出区间内必须看见该项的镜号，指定画面不能标 hiddenBy。实际构图须看图。
--previous 指向同一节的上版 JSON。additionalFrames 子镜标 position 为 before 时排在主镜前，after 或省略时排在主镜后。同侧保持数组顺序。旧稿带图的 landing 排在镜尾。
局部返修可重复加 --preserve 握法 等字段名。上版该字段各区间须有 expectedValue。本版须保留该值、起止镜号和原画幅顺序，可插入同状态子镜。按 preservationReview 逐幅人工看图。
按画面顺序对照旁白、动作、机位、sourceState、相邻镜号和转场。scenePrompt 已改但仍用同一张原画时提示复查。
同镜号换图而本版其他画面仍用其旧图时，transitionReview 提示核对复用处。此项只比对已核实的文件字节。
artComparison 汇报两版实际核图数量及未核镜号。只提供纯文字分镜时，不能根据空结果认定没有旧图。
narrationReview 按两版各自的口播顺序列出改动段落和前后各一镜有声台词。跳过无词画面，重叠或相邻段合并。请人工连读。
visualDesign 的 settingsRevision、characters、overrides 或 references 有变时，reusedArtReview.matches 按原图文件哈希列出沿用的旧图，含改号镜。未能验图的镜号见 unverified。
按两份 JSON 各自目录读取 art 或 image 原图计算 SHA-256。无法取图时使用 artSha256 或 imageSha256，缺少摘要时提示人工复核。
transitionReview 列出需复看两侧画面的接点和新旧转场原文。to 为空表示片尾。提醒不影响 valid。`);
    else {
      if (positionals.length !== 1 || values.previous === '' || values.root === '') throw Error('Invalid arguments');
      const result = await checkStoryboardSources(positionals[0], values.root, values.previous, values.preserve, {
        strictCraft: Boolean(values['strict-craft']),
      });
      console.log(JSON.stringify(result, null, 2));
      if (!result.valid) process.exitCode = 2;
    }
  } catch (error) { console.error(String(error)); process.exitCode = 1; }
}
