import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkStoryboardSources, textHash } from './check-storyboard-sources.js';
import { lintNarration, readNarration } from './read-narration.js';
const dirs: string[] = [];
afterEach(async () => { for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true }); });
async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), 're0-source-')); dirs.push(root);
  const source = 'First event.\nSecond event.\n';
  await writeFile(path.join(root, 'novel.md'), source);
  const shots = ['01', '02'].map((id, index) => {
    const narration = `Narration ${id}`, frameDescription = `Frame ${id}`;
    return { id, narration, frameDescription, sourceLines: [[index + 1, index + 1]], sourceNotes: 'Existing notes retained', sourceReview: {
      sourceRefs: [`novel#a${id}`], eventIds: ['e' + id], mustKeep: ['Preserve this event'], knowledge: ['current-state'], forbiddenAdditions: [],
      visualRequirements: [{ description: 'A visible action', basis: 'explicit', sourceRefs: [`novel#a${id}`] }],
      status: 'reviewed', checkedNarrationSha256: textHash(narration), checkedFrameDescriptionSha256: textHash(frameDescription),
    } };
  });
  const board = { source: 'novel.md', sourceSha256: textHash(source), sourceMapping: {
    documents: [{ id: 'novel', file: 'novel.md', sha256: textHash(source), anchors: [{ id: 'a01', quote: 'First event.', lineRange: [1, 1] }, { id: 'a02', quote: 'Second event.', lineRange: [2, 2] }] }],
    events: shots.map(s => ({ id: 'e' + s.id, summary: 'An event', sourceRefs: s.sourceReview.sourceRefs, shotIds: [s.id] })),
    states: [{ id: 'current-state', description: 'Current knowledge and ability', sourceRefs: ['novel#a01'] }],
  }, shots };
  const file = path.join(root, 'storyboard.json');
  const check = async () => { await writeFile(file, JSON.stringify(board)); return checkStoryboardSources(file, root); };
  return { root, board, file, check };
}
test('compatible source/shot fields validate without claiming semantic correctness', async () => {
  const f = await fixture(), result = await f.check(); assert.equal(result.valid, true); assert.equal(result.semanticReview, 'not-automated');
  assert.equal('continuityReview' in result, false);
  assert.equal(f.board.shots[0].sourceNotes, 'Existing notes retained');
  assert.deepEqual(result.dialogueReview, []);
});

test('a fixed costume must match its source even if all shots agree on the wrong outfit', async () => {
  const { board, check } = await fixture();
  const track = { key: '衣装', from: '01', to: '02', expectedValue: '浅米色旅行服', compareVisible: true };
  Object.assign(board, { visualDesign: { continuityTracks: [track] } });
  for (const shot of board.shots) Object.assign(shot, { sourceState: { 衣装: '蓝金短衣' } });
  const result = await check();
  assert.equal(result.valid, false);
  assert.deepEqual(result.issues.map(i => i.scope), ['shot:01:sourceState.衣装', 'shot:02:sourceState.衣装']);
  assert.match(result.issues[0].message, /浅米色旅行服.*蓝金短衣/);
  for (const shot of board.shots) Object.assign(shot, { sourceState: { 衣装: track.expectedValue } });
  const corrected = await check();
  assert.equal(corrected.valid, true);
  assert.equal(corrected.continuityReview?.length, 1);
  track.expectedValue = '  ';
  assert.equal((await check()).issues[0].scope, 'visualDesign.continuityTracks');
});

test('a hidden reverse angle cannot break a held pose before the reply, even with a reason', async () => {
  const { board, check } = await fixture();
  const track = { key: '姿态', from: '01', to: '01B', expectedValue: '鞠躬' };
  Object.assign(board, { visualDesign: { continuityTracks: [track] } });
  const pose = { value: '站直', hiddenBy: '反打听者', reason: '开始回答' };
  Object.assign(board.shots[0], { sourceState: { 姿态: '鞠躬' }, additionalFrames: [{ id: '01B', sourceState: { 姿态: pose } }] });
  Object.assign(board.shots[1], { sourceState: { 姿态: '站直' } });
  assert.deepEqual((await check()).issues.map(i => i.scope), ['shot:01B:sourceState.姿态']);
  pose.value = '鞠躬';
  assert.equal((await check()).valid, true);
});

async function repairFixture() {
  const { board, file, root } = await fixture();
  const grip = { key: '握法', from: '01', to: '02', expectedValue: '右手正握' };
  const weapon = { ...grip, key: '剑形', expectedValue: '窄刃' };
  const continuityTracks = [grip, weapon];
  const insert = { id: '01B', sourceState: { 握法: { value: '右手正握', hiddenBy: '袖口' }, 剑形: '窄刃' } };
  const states = board.shots.map(shot => Object.assign(shot, {
    sourceState: { 握法: grip.expectedValue, 剑形: weapon.expectedValue },
  }).sourceState);
  const additionalFrames = [insert];
  Object.assign(board.shots[0], { additionalFrames });
  Object.assign(board, { visualDesign: { continuityTracks } });
  const prior = path.join(root, 'prior.json');
  await writeFile(prior, JSON.stringify(board));
  const compare = async (...keys: string[]) => {
    await writeFile(file, JSON.stringify(board));
    return checkStoryboardSources(file, root, prior, keys);
  };
  return { file, root, prior, compare, grip, weapon, continuityTracks, states, additionalFrames, insert };
}

test('local repair can change the blade while preserving the grip, even across a new hidden frame', async () => {
  const { compare, weapon, states, additionalFrames, insert, file, root, prior } = await repairFixture();
  weapon.expectedValue = '宽刃';
  for (const state of [...states, insert.sourceState]) state.剑形 = '宽刃';
  const extra = structuredClone(insert);
  extra.id = '01C';
  additionalFrames.push(extra);
  const result = await compare('握法');
  assert.equal(result.valid, true);
  assert.deepEqual(result.preservationReview, [
    { key: '握法', from: '01', to: '02', expectedValue: '右手正握', frameIds: ['01', '01B', '01C', '02'] },
  ]);
  const script = fileURLToPath(new URL('./check-storyboard-sources.ts', import.meta.url));
  const cli = spawnSync(process.execPath, ['--import', 'tsx', script, file, '--previous', prior, '--root', root,
    '--preserve', '握法', '--preserve', '剑形'], { encoding: 'utf8' });
  assert.equal(cli.status, 2, cli.stderr);
  assert.deepEqual(JSON.parse(cli.stdout).issues.map((i: { scope: string }) => i.scope), ['preserve:剑形']);
  extra.sourceState.握法.value = '反握';
  assert.equal((await compare('握法')).issues[0].scope, 'shot:01C:sourceState.握法');
});

test('preserving an approved state rejects rewritten, narrowed and removed constraints or dropped cuts', async () => {
  const { compare, grip, states, additionalFrames, insert, continuityTracks } = await repairFixture();
  additionalFrames.pop();
  assert.match((await compare('握法')).issues[0].message, /画幅被删/);
  additionalFrames.push(insert);
  grip.to = '01B';
  assert.equal((await compare('握法')).valid, false);
  grip.to = '02';
  grip.expectedValue = insert.sourceState.握法.value = '左手反握';
  for (const state of states) state.握法 = grip.expectedValue;
  assert.equal((await compare()).valid, true);
  assert.equal((await compare('握法')).valid, false);
  continuityTracks.shift();
  assert.equal((await compare('握法')).valid, false);
});

test('preserve never silently accepts missing evidence or an inconsistent earlier board', async () => {
  const { compare, prior, file, root } = await repairFixture();
  await assert.rejects(checkStoryboardSources(file, root, undefined, ['握法']), /--previous/);
  await assert.rejects(compare('  '), /nonempty/);
  assert.equal((await compare('错别字')).valid, false);
  const old = JSON.parse(await readFile(prior, 'utf8'));
  delete old.visualDesign.continuityTracks[1].expectedValue;
  old.shots[0].sourceState.握法 = '反握';
  await writeFile(prior, JSON.stringify(old));
  assert.match((await compare('握法')).issues[0].message, /上版 shot:01/);
  assert.match((await compare('剑形')).issues[0].message, /expectedValue/);
});

test('a required formation must be on screen in the specified shots even if its offscreen state is unchanged', async () => {
  const { board, check } = await fixture();
  const value = '两骑和后方步兵';
  const track = { key: '中路', from: '01', to: '02A', expectedValue: value, visibleAt: ['01', '02', '02A'] };
  Object.assign(board, { visualDesign: { continuityTracks: [track] } });
  const closeup = { value, hiddenBy: '弓手特写' };
  const hidden = { 中路: closeup }, visible = { 中路: value };
  Object.assign(board.shots[0], { sourceState: visible, additionalFrames: [{ id: '01B', sourceState: hidden }] });
  const cutaway = { id: '02A', sourceState: hidden };
  Object.assign(board.shots[1], { sourceState: hidden, additionalFrames: [cutaway] });
  const drift = await check();
  assert.equal(drift.valid, false);
  assert.deepEqual(drift.issues.map(i => i.scope), ['shot:02:sourceState.中路', 'shot:02A:sourceState.中路']);
  assert.ok(drift.issues.every(i => i.message.includes('visibleAt')));
  Object.assign(board.shots[1], { sourceState: visible });
  Object.assign(cutaway, { sourceState: visible });
  const corrected = await check();
  assert.equal(corrected.valid, true);
  assert.deepEqual(corrected.continuityReview?.map(x => [x.from, x.to]), [['01', '02']]);
  track.to = '02';
  track.visibleAt.push('missing');
  const badIds = await check();
  assert.equal(badIds.issues.length, 2);
  assert.match(badIds.issues[0].message, /visibleAt.*02A/);
  assert.match(badIds.issues[1].message, /visibleAt.*missing/);
  track.visibleAt = [];
  assert.equal((await check()).issues[0].scope, 'visualDesign.continuityTracks');
});

test('first pass pairs a possible reply with the planned picture and cut without failing review', async () => {
  const { board, check } = await fixture();
  const [ask, end] = board.shots;
  ask.narration = '怎么才能化开？总督认真答他，「心与冰并无关联。」';
  Object.assign(ask, { transition: '切昴闭眼' });
  end.narration = '「真是这样吗？！」';
  for (const shot of board.shots) shot.sourceReview.checkedNarrationSha256 = textHash(shot.narration);
  const result = await check();
  assert.equal(result.valid, true);
  assert.equal(result.semanticReview, 'not-automated');
  assert.deepEqual(result.dialogueReview, [{
    id: ask.id, reasons: ['问句后还有正文'], narration: ask.narration,
    frameDescription: ask.frameDescription, transition: '切昴闭眼',
  }]);
});

test('dialogue hints persist for unchanged shots, combine reasons and never waive a stale review', async () => {
  const { board, check, file, root } = await fixture();
  board.shots[0].narration = '“慢着。”\n“说吧。”';
  board.shots[1].narration = '「真的?」「嗯。」';
  for (const shot of board.shots) shot.sourceReview.checkedNarrationSha256 = textHash(shot.narration);
  const prior = path.join(root, 'prior.json');
  await writeFile(prior, JSON.stringify(board));
  await check();
  const result = await checkStoryboardSources(file, root, prior);
  assert.deepEqual(result.dialogueReview.map(item => item.reasons),
    [['同镜多段引语'], ['问句后还有正文', '同镜多段引语']]);
  assert.deepEqual(result.narrationReview, { previous: [], current: [] });
  board.shots[1].narration = '「真的?」「当然。」';
  assert.equal((await check()).valid, false);
});

test('a question at the cut includes the next spoken line, even across silent inserts and a change of subject', async () => {
  const { board, check } = await fixture();
  const [ask, end] = board.shots;
  ask.narration = '她问：「你来这里做什么？！」';
  end.narration = '“谁告诉你的?”';
  const reply = { id: '02A', position: 'before', page: { voice: '他没回答。「你听见了吗?」', cut: '停在门口。' } };
  Object.assign(ask, { additionalFrames: [{ id: '01B' }, { id: '01C', narration: '  ' }] });
  Object.assign(end, { additionalFrames: [reply] });
  for (const s of board.shots) s.sourceReview.checkedNarrationSha256 = textHash(s.narration);
  const result = await check();
  assert.equal(result.valid, true);
  assert.equal(result.semanticReview, 'not-automated');
  assert.deepEqual(result.dialogueReview.map(s => s.id), ['01', '02A']);
  assert.deepEqual(result.dialogueReview[0].nextSpoken, { id: '02A', narration: reply.page.voice });
  assert.deepEqual(result.dialogueReview[1].nextSpoken, { id: end.id, narration: end.narration });
  assert.equal(result.dialogueReview[1].transition, reply.page.cut);
  ask.narration = '他问过路了吗？她摇摇头。「你要出门？」';
  const stale = await check();
  assert.equal(stale.valid, false);
  assert.deepEqual(stale.dialogueReview[0].reasons, ['问句后还有正文', '镜尾提问，连读下一段口播']);
});

test('readback gives only spoken text, including indirect speech, in cut order before source review', () => {
  const board = { shots: [
    { id: 'a', narration: '  他问起了她的家人。 ', title: '原意', frameDescription: '看向门外',
      additionalFrames: [
        { id: 'pause', narration: '  ' }, { id: 'lead', position: 'before', page: { voice: '她突然停步。' } },
        { id: 'b', narration: '她笑了。「怎么，想拿家人要挟我？」', page: { voice: '旧口播' } },
      ], landing: { id: 'c', art: 'end.png', page: { voice: '她在开玩笑。' } } },
    { id: 'd', narration: '他没笑。', sourceReview: { mustKeep: ['他很着急'] } },
  ] };
  const lines = ['她突然停步。', '他问起了她的家人。', '她笑了。「怎么，想拿家人要挟我？」', '她在开玩笑。', '他没笑。'];
  assert.equal(readNarration(board), lines.join('\n'));
  assert.equal(readNarration(board, { shot: 'b' }), lines.slice(1, 4).join('\n'));
  assert.equal(readNarration(board, { shot: 'lead' }), lines.slice(0, 2).join('\n'));
  assert.equal(readNarration(board, { shot: 'd' }), lines.slice(-2).join('\n'));
  for (const shot of ['pause', 'missing']) assert.throws(() => readNarration(board, { shot }), /镜号/);
  assert.throws(() => readNarration({ shots: [{ id: 'a' }] }), /未找到口播/);
  assert.throws(() => readNarration({ shots: [{ id: 'a', narration: ['坏数据'] }] }), /口播须为文本/);
});

test('stop the first reading at a question without leaking a later explanation', () => {
  const board = { shots: [
    { id: '12', narration: '那件事还没完吧？', additionalFrames: [{ id: '12A' }] },
    { id: '13', narration: '她转向窗外。' },
    { id: '14', narration: '谁告诉你的？' },
    { id: '15', narration: '他这才说起了那封信。' },
  ] };
  const setup = '那件事还没完吧？\n她转向窗外。\n谁告诉你的？';
  assert.equal(readNarration(board, { from: '12', to: '14' }), setup);
  assert.equal(readNarration(board, { to: '14' }), setup);
  assert.equal(readNarration(board, { from: '14' }), '谁告诉你的？\n他这才说起了那封信。');
  assert.equal(readNarration(board, { from: '13', to: '13' }), '她转向窗外。');
  assert.throws(() => readNarration(board, { from: '15', to: '12' }), /播放顺序/);
  assert.throws(() => readNarration(board, { from: '12A' }), /镜号/);
  assert.throws(() => readNarration(board, { to: '14', shot: '12' }), /同用/);
});

test('read-narration CLI does not include directions, review hints or IDs in the reading', async () => {
  const { board, file, check } = await fixture();
  board.shots[0].narration = '谁要见我？';
  board.shots[1].narration = '他没说。';
  await check();
  const script = fileURLToPath(new URL('./read-narration.ts', import.meta.url));
  const run = (id: string) => spawnSync(process.execPath, ['--import', 'tsx', script, file, '--shot', id], { encoding: 'utf8' });
  const result = run('01');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '谁要见我？\n他没说。\n');
  const bad = run('03');
  assert.equal(bad.status, 1);
  assert.equal(bad.stdout, '');
});

test('reference edits trigger reused art review even when both boards omit the settings revision', async () => {
  const { root, board, file, check } = await fixture();
  const prior = path.join(root, 'prior.json');
  const design = { characters: 'base.png', overrides: ['costume.png'], references: 'street.png' };
  Object.assign(board, { visualDesign: design });
  Object.assign(board.shots[0], { art: 'old.png' });
  await writeFile(path.join(root, 'old.png'), 'same');
  await writeFile(prior, JSON.stringify(board));
  const compare = async () => { await check(); return checkStoryboardSources(file, root, prior); };
  assert.equal((await compare()).reusedArtReview, undefined);
  Object.assign(board, { visualDesign: { ...design, overrides: ['travel.png'], references: 'wood.png' } });
  const result = await compare();
  assert.equal(result.valid, true);
  assert.deepEqual(result.reusedArtReview?.changedReferences, ['overrides', 'references']);
  assert.deepEqual(result.reusedArtReview?.matches.map(m => m.id), ['01']);
  assert.deepEqual(result.reusedArtReview?.unverified.current, ['02']);
  Object.assign(board, { visualDesign: { ...design, characters: 'new.png' } });
  assert.deepEqual((await compare()).reusedArtReview?.changedReferences, ['characters']);
});

test('a prompt-only change surfaces the unchanged drawing and both neighboring transitions', async () => {
  const { root, board, file, check } = await fixture();
  const prior = path.join(root, 'prior.json');
  const panel = { id: '01B', art: 'run.png', scenePrompt: '蓝衣棕靴' };
  Object.assign(board.shots[0], { additionalFrames: [panel] });
  await writeFile(path.join(root, panel.art), 'unchanged image');
  await writeFile(prior, JSON.stringify(board));
  panel.scenePrompt = '白布裹足';
  await check();
  const result = await checkStoryboardSources(file, root, prior);
  assert.equal(result.valid, true);
  assert.deepEqual(result.narrationReview, { previous: [], current: [] });
  assert.deepEqual(result.transitionReview?.map(t => [t.from, t.to, t.reasons]), [
    ['01', '01B', ['01B 绘图提示已改，仍沿用原画']],
    ['01B', '02', ['01B 绘图提示已改，仍沿用原画']],
  ]);
});

test('readback spans the setup and response across silent drawings without repeating overlapping lines', async () => {
  const { root, board, file, check } = await fixture();
  const prior = path.join(root, 'prior.json');
  const setup = { id: '45', page: { voice: '光靠嘴可不行' } };
  const reply = { id: '46', narration: '那怎么办？' };
  Object.assign(board.shots[1], { additionalFrames: [
    { id: '44', position: 'before', narration: '先听我的条件。' },
    { ...setup, position: 'before' }, { id: '45B', position: 'before', narration: '  ' },
    { ...reply, position: 'before' }, { id: '47', position: 'before', narration: '告辞！' },
  ] });
  await writeFile(prior, JSON.stringify(board));
  setup.page.voice = '别靠嘴，还得说句够帅的台词！';
  await check();
  const result = await checkStoryboardSources(file, root, prior);
  assert.equal(result.valid, true);
  assert.equal(result.semanticReview, 'not-automated');
  assert.deepEqual(result.narrationReview?.previous[0].map(line => line.narration),
    ['先听我的条件。', '光靠嘴可不行', '那怎么办？']);
  assert.deepEqual(result.narrationReview?.current, [[
    { id: '44', narration: '先听我的条件。' }, { id: '45', narration: setup.page.voice }, reply,
  ]]);
});

test('readback includes the newly joined lines after a deletion in either revision', async () => {
  const { root, board, file, check } = await fixture();
  const prior = path.join(root, 'prior.json');
  await check();
  Object.assign(board.shots[0], { additionalFrames: [{ id: '01A', narration: '补一句。' }] });
  await writeFile(prior, JSON.stringify(board));
  const deletion = await checkStoryboardSources(file, root, prior);
  assert.deepEqual(deletion.narrationReview?.previous[0].map(item => item.id), ['01', '01A', '02']);
  assert.deepEqual(deletion.narrationReview?.current[0].map(item => item.id), ['01', '02']);
  const insert = await checkStoryboardSources(prior, root, file);
  assert.deepEqual(insert.narrationReview?.current, deletion.narrationReview?.previous);
});

test('before subshots are checked in display order, including mixed before and after inserts', async () => {
  const { root, board, file, check } = await fixture();
  const prior = path.join(root, 'prior.json');
  const lead = { id: '02A', position: 'before', sourceState: { city: '烟幕' }, cue: '等烟散开' };
  Object.assign(board.shots[1], { sourceState: { city: '烟幕' }, additionalFrames: [
    { id: '02C', position: 'after', sourceState: { city: '烟幕' } }, lead,
    { id: '02D', sourceState: { city: '烟幕' } },
    { id: '02B', position: 'before', sourceState: { city: '烟幕' } },
  ] });
  Object.assign(board, { visualDesign: { continuityTracks: [
    { key: 'city', from: '02A', to: '02D', compareVisible: true },
  ] } });
  await writeFile(prior, JSON.stringify(board));
  const result = await check();
  assert.equal(result.valid, true);
  assert.deepEqual(result.continuityReview?.map(c => [c.from, c.to]), [
    ['02A', '02B'], ['02B', '02'], ['02', '02C'], ['02C', '02D'],
  ]);
  assert.deepEqual((await checkStoryboardSources(file, root, prior)).transitionReview, []);
  lead.position = 'after';
  await check();
  const edits = await checkStoryboardSources(file, root, prior);
  assert.deepEqual(edits.transitionReview?.map(c => [c.from, c.previousTo, c.to]), [
    ['01', '02A', '02B'], ['02C', '02D', '02A'], ['02A', '02B', '02D'],
  ]);
  lead.position = 'befroe';
  await assert.rejects(check(), /position.*02/);
});

test('includes a legacy landing drawing between the main action and the next shot', async () => {
  const { root, board, file, check } = await fixture();
  const prior = path.join(root, 'prior.json');
  Object.assign(board.shots[0], { landing: 'a descriptive note' });
  await writeFile(prior, JSON.stringify(board));
  Object.assign(board.shots[0], { landing: { id: '01L', art: 'landing.png', transition: '下一次发力' } });
  await check();
  const report = await checkStoryboardSources(file, root, prior);
  assert.deepEqual(report.transitionReview?.map(c => [c.from, c.to]), [['01', '01L'], ['01L', '02']]);
});

test('tracks preserve offscreen positions across subshots and flag the next visible comparison', async () => {
  const { board, check } = await fixture();
  const keys = ['昴', '屋面', '持管手'];
  Object.assign(board, { visualDesign: { continuityTracks: keys.map(key => ({ key, from: '01', to: '02' })) } });
  const initial = { 昴: '左侧原瓦列', 屋面: '完整', 持管手: '右手' };
  const cut = { id: '01B', sourceState: {
    昴: { value: initial.昴, hiddenBy: '画幅只含右坡' },
    屋面: { value: '右侧缺口', reason: '落脚处下沉崩开' }, 持管手: '右手',
  } };
  Object.assign(board.shots[0], { sourceState: initial, additionalFrames: [cut] });
  const end = { ...initial, 屋面: cut.sourceState.屋面.value };
  Object.assign(board.shots[1], { sourceState: end });
  const pass = await check();
  assert.equal(pass.valid, true);
  assert.deepEqual(pass.continuityReview, [
    { key: '昴', from: '01', to: '02', reason: '重新入画，复看上次可见的位置和状态' },
    { key: '屋面', from: '01', to: '01B', reason: '落脚处下沉崩开' },
  ]);
  Object.assign(end, { 昴: '右侧', 屋面: '完整', 持管手: '左手' });
  const drift = await check();
  assert.equal(drift.valid, false);
  assert.deepEqual(drift.issues.map(i => i.scope), keys.map(k => 'shot:02:sourceState.' + k));
  assert.ok(drift.issues.every(i => i.message.includes('reason')));
});

test('optional comparison follows the same visible grip through a close-up, cutaway and change of hold', async () => {
  const { board, check } = await fixture();
  const track = { key: '右手', from: '01', to: '02', compareVisible: true };
  Object.assign(board, { visualDesign: { continuityTracks: [track] } });
  const grip = '揪住衣领';
  Object.assign(board.shots[0], { sourceState: { 右手: grip }, additionalFrames: [
    { id: '01B', sourceState: { 右手: { value: grip } } },
    { id: '01C', sourceState: { 右手: { value: grip, hiddenBy: '切到伤者' } } },
    { id: '01D', sourceState: { 右手: { value: grip, hiddenBy: '脸部特写' } } },
  ] });
  Object.assign(board.shots[1], { sourceState: { 右手: { value: '扼喉', reason: '说到时间时改握' } } });
  const result = await check();
  assert.equal(result.valid, true);
  assert.deepEqual(result.continuityReview?.map(x => [x.from, x.to]), [
    ['01', '01B'], ['01D', '02'], ['01B', '02'],
  ]);
  assert.match(result.continuityReview![0].reason, /接点与遮挡/);
  track.compareVisible = false;
  assert.deepEqual((await check()).continuityReview, result.continuityReview!.slice(1));
  Object.assign(track, { compareVisible: 'true' });
  assert.equal((await check()).valid, false);
});

test('a declared continuity interval cannot skip a subshot or silently use the wrong boundaries', async () => {
  const { board, check } = await fixture();
  const interval = { key: '路伊', from: '01', to: '02' };
  Object.assign(board, { visualDesign: { continuityTracks: [interval] } });
  for (const shot of board.shots) Object.assign(shot, { sourceState: { 路伊: '左侧' } });
  const cut = { id: '01B', sourceState: {} };
  Object.assign(board.shots[0], { additionalFrames: [cut] });
  assert.equal((await check()).issues[0].scope, 'shot:01B:sourceState.路伊');
  Object.assign(cut.sourceState, { 路伊: { value: '左侧', hiddenBy: ' ' } });
  assert.equal((await check()).valid, false);
  for (const to of ['01', '03']) {
    Object.assign(interval, { from: '02', to });
    assert.match((await check()).issues[0].message, /起止镜号/);
  }
  interval.key = '';
  assert.equal((await check()).issues[0].scope, 'visualDesign.continuityTracks');
});
test('source drift, incorrect quotes and wrong line ranges are rejected', async () => {
  const f = await fixture(); await writeFile(path.join(f.root, 'novel.md'), 'Changed event.\nSecond event.\n');
  let r = await f.check(); assert.equal(r.valid, false); assert.ok(r.issues.some(i => i.message.includes('version changed')));
  f.board.sourceMapping.documents[0].anchors[1].lineRange = [1, 1];
  r = await f.check(); assert.ok(r.issues.some(i => i.message.includes('outside declared line')));
});
test('unknown knowledge, dangling references and uncovered declared events are rejected', async () => {
  const f = await fixture(); f.board.shots[0].sourceReview.knowledge = ['unknown'];
  f.board.shots[0].sourceReview.sourceRefs = ['novel#missing'];
  f.board.sourceMapping.events[1].shotIds = ['99'];
  const r = await f.check(); assert.equal(r.valid, false);
  for (const term of ['Unknown state', 'Unknown source reference', 'Unknown shot']) assert.ok(r.issues.some(i => i.message.includes(term)));
});
test('staging needs its own decision reference rather than pretending to be explicit text', async () => {
  const f = await fixture(); const v = f.board.shots[0].sourceReview.visualRequirements[0] as { description: string; basis: string; sourceRefs?: string[]; decisionReference?: string };
  v.basis = 'staging'; delete v.sourceRefs;
  assert.equal((await f.check()).valid, false);
  v.decisionReference = 'shot01-staging-decision'; assert.equal((await f.check()).valid, true);
});
test('text edits invalidate manual review; an unchanged reviewed neighbor stays bound', async () => {
  const f = await fixture(); f.board.shots[0].narration = 'Changed narration';
  let r = await f.check(); assert.ok(r.issues.some(i => i.scope === 'shot:01' && i.message.includes('narration')));
  assert.equal(r.issues.some(i => i.scope === 'shot:02'), false);
  f.board.shots[0].sourceReview.checkedNarrationSha256 = textHash('Changed narration');
  f.board.shots[0].sourceReview.status = 'pending'; r = await f.check(); assert.equal(r.valid, false);
});
test('declared event order and reciprocal shot mapping must match', async () => {
  const f = await fixture(); f.board.sourceMapping.events.reverse();
  assert.ok((await f.check()).issues.some(i => i.message.includes('event order')));
  f.board.sourceMapping.events.reverse(); f.board.shots[0].sourceReview.eventIds = [];
  assert.ok((await f.check()).issues.some(i => i.message.includes('reciprocal event')));
});
test('unchanged outgoing text is flagged when the next shot replaces art under the same filename', async () => {
  const { root, board, file } = await fixture();
  const previous = path.join(root, 'v1/storyboard.json');
  await mkdir(path.dirname(previous));
  Object.assign(board.shots[0], { transition: '顺着昴的视线切到悬瓦。' });
  Object.assign(board.shots[1], { art: '02.png', transition: '切到片尾。' });
  for (const json of [previous, file]) await writeFile(json, JSON.stringify(board));
  await writeFile(path.join(root, 'v1/02.png'), 'steps');
  await writeFile(path.join(root, '02.png'), 'steps');
  assert.equal((await checkStoryboardSources(file, root)).transitionReview, undefined);
  assert.deepEqual((await checkStoryboardSources(file, root, previous)).transitionReview, []);
  await writeFile(path.join(root, '02.png'), 'finger lifting tiles');
  const script = fileURLToPath(new URL('./check-storyboard-sources.ts', import.meta.url));
  const cli = spawnSync(process.execPath, ['--import', 'tsx', script, file, '--previous', previous, '--root', root], { encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
  const { valid, transitionReview } = JSON.parse(cli.stdout);
  assert.equal(valid, true);
  assert.deepEqual(transitionReview[0], {
    from: '01', to: '02', previousTo: '02', transition: '顺着昴的视线切到悬瓦。', previousTransition: '顺着昴的视线切到悬瓦。',
    reasons: ['02 原画变化'],
  });
  assert.equal(transitionReview[1].to, null);
});
test('text-only comparison does not imply any cutaway artwork was verified', async () => {
  const { root, board, file, check } = await fixture();
  const previous = path.join(root, 'prior.json');
  await writeFile(previous, JSON.stringify(board));
  await check();
  const result = await checkStoryboardSources(file, root, previous);
  assert.equal(result.valid, true);
  assert.deepEqual(result.transitionReview, []);
  assert.deepEqual(result.artComparison, {
    previousVerified: 0, currentVerified: 0, unverified: { previous: ['01', '02'], current: ['01', '02'] },
  });
});
test('a local redraw flags a distant cutaway still using the old drawing without a settings revision', async () => {
  const { root, board, file, check } = await fixture();
  const previous = path.join(root, 'prior.json');
  const old = 'wide shot', current = 'revised shot';
  for (const [name, bytes] of [['old', old], ['copy', old], ['new', current]]) {
    await writeFile(path.join(root, name + '.png'), bytes);
  }
  const cutaway = { id: '02A', image: 'copy.png' };
  Object.assign(board.shots[0], { art: 'old.png' });
  Object.assign(board.shots[1], { additionalFrames: [cutaway] });
  await writeFile(previous, JSON.stringify(board));
  const compare = async () => { await check(); return checkStoryboardSources(file, root, previous); };
  assert.deepEqual((await compare()).transitionReview, []);
  Object.assign(board.shots[0], { art: 'new.png' });
  for (const id of ['02A', '02B']) {
    cutaway.id = id;
    const result = await compare();
    assert.equal(result.valid, true);
    assert.deepEqual(result.artComparison, {
      previousVerified: 2, currentVerified: 2, unverified: { previous: ['02'], current: ['02'] },
    });
    assert.deepEqual(result.transitionReview?.filter(cut => cut.reasons.some(r => r.includes(id + ' 仍用 01 已换下')))
      .map(cut => [cut.from, cut.to]), [['02', id], [id, null]]);
  }
  for (const image of ['new.png', 'missing.png']) {
    Object.assign(cutaway, { image, imageSha256: image === 'new.png' ? textHash(current) : textHash(old) });
    assert.equal((await compare()).transitionReview?.some(cut => cut.reasons.some(r => r.includes('已换下'))), false);
  }
});
test('a settings revision surfaces reused bytes even after renumbering, without certifying missing or stale art', async () => {
  const { root, board, file, check } = await fixture();
  const prior = path.join(root, 'prior.json');
  const art = 'approved.png';
  await writeFile(path.join(root, art), 'close-up');
  await writeFile(path.join(root, 'renamed.png'), 'close-up');
  await writeFile(path.join(root, 'new.png'), 'new art');
  const hash = textHash('close-up');
  await writeFile(prior, JSON.stringify({ shots: [
    { id: '00', art, additionalFrames: [{ id: '00B', image: art }] },
    { id: '01', art: 'lost.png', artSha256: hash },
    { id: '02', art: 'new.png', artSha256: hash },
  ] }));
  const first = { id: '01B', image: 'renamed.png', imageSha256: hash };
  Object.assign(board.shots[0], { art: 'new.png', additionalFrames: [first] });
  Object.assign(board.shots[1], { art: 'missing.png', artSha256: hash });
  const compare = async () => { await check(); return checkStoryboardSources(file, root, prior); };
  const baseline = await compare();
  assert.equal('reusedArtReview' in baseline, false);
  Object.assign(board, { visualDesign: { settingsRevision: 'current' } });
  const result = await compare();
  assert.equal(result.valid, true);
  assert.deepEqual(result.transitionReview, baseline.transitionReview);
  assert.deepEqual(result.reusedArtReview, {
    previousRevision: null, currentRevision: 'current',
    matches: [{ id: '01B', previousIds: ['00', '00B'], sha256: hash }],
    unverified: { previous: ['01', '02'], current: ['02'] },
  });
  first.imageSha256 = textHash('stale record');
  const stale = await compare();
  assert.deepEqual(stale.reusedArtReview!.matches, []);
  assert.deepEqual(stale.reusedArtReview!.unverified.current, ['01B', '02']);
  await writeFile(prior, JSON.stringify(board));
  assert.equal('reusedArtReview' in await compare(), false);
});

test('compare changed neighbors by ID through inserts, removals and reordering', async () => {
  const { root, board, file, check } = await fixture(), previous = path.join(root, 'prior.json');
  const [a, b] = board.shots;
  assert.equal((await check()).valid, true);
  async function compare(shots: unknown[]) {
    await writeFile(previous, JSON.stringify({ shots }));
    const result = await checkStoryboardSources(file, root, previous);
    assert.equal(result.valid, true);
    return result.transitionReview!;
  }
  const inserted = await compare([a]);
  assert.deepEqual(inserted.map(c => [c.from, c.to]), [['01', '02'], ['02', null]]);
  assert.ok(inserted[0].reasons.includes('02 新增'));
  const deleted = await compare([a, { id: '01B' }, b]);
  assert.deepEqual(deleted.map(c => [c.from, c.previousTo, c.to]), [['01', '01B', '02']]);
  const reordered = await compare([b, a]);
  assert.deepEqual(reordered.map(c => c.previousTo), [null, '01']);
  const edited = await compare([{ ...a, transition: 'Old transition' }, { ...b, narration: 'Old narration', frameDescription: 'Old action' }]);
  assert.equal(edited[0].previousTransition, 'Old transition');
  assert.deepEqual(edited[0].reasons, ['02 旁白变化', '02 动作或运镜说明变化', '转场文字变化']);
  assert.deepEqual((await compare([a, { ...b, art: 'missing.png' }]))[0].reasons, ['02 原画未能比对']);
  Object.assign(b, { art: 'missing-v2.png', artSha256: textHash('same image') });
  await check();
  assert.deepEqual(await compare([a, { ...b, art: 'missing-v1.png' }]), []);
  // Both JSON files resolve to the same overwritten path. The prior hash still proves a change.
  await writeFile(path.join(root, 'missing-v2.png'), 'same image');
  const overwritten = await compare([a, { ...b, artSha256: textHash('previous image') }]);
  assert.deepEqual(overwritten[0].reasons, ['02 原画与记录的哈希不符']);
  await assert.rejects(compare([a, a]), /Duplicate shot ID/);
});
test('same-name image edits prompt review of actual cuts through additional frames', async () => {
  const { root, board, file } = await fixture();
  const previous = path.join(root, 'v1/storyboard.json');
  await mkdir(path.dirname(previous));
  Object.assign(board.shots[0], {
    transition: '切到踏瓦。', additionalFrames: [{ id: '01B', image: '01b.png', cue: '跟到落地。' }],
  });
  Object.assign(board.shots[1], {
    image: '02.png', additionalFrames: [{ id: '02B', image: '02b.png', page: { cut: '切到反应。' } }, { id: '02C' }],
  });
  for (const json of [previous, file]) {
    await writeFile(json, JSON.stringify(board));
    for (const name of ['01b.png', '02.png', '02b.png']) await writeFile(path.join(path.dirname(json), name), name);
  }
  const compare = () => checkStoryboardSources(file, root, previous);
  assert.deepEqual((await compare()).transitionReview, []);
  for (const name of ['01b.png', '02.png', '02b.png']) await writeFile(path.join(root, name), 'revised ' + name);
  const { valid, shotsChecked, transitionReview } = await compare();
  assert.equal(valid, true);
  assert.equal(shotsChecked, 2);
  assert.deepEqual(transitionReview!.map(c => [c.from, c.to, c.transition, c.reasons]), [
    ['01', '01B', '切到踏瓦。', ['01B 原画变化']],
    ['01B', '02', '跟到落地。', ['01B 原画变化', '02 原画变化']],
    ['02', '02B', null, ['02 原画变化', '02B 原画变化']],
    ['02B', '02C', '切到反应。', ['02B 原画变化']],
  ]);
});
test('state, camera and outgoing cue edits survive subshot matching without flagging reordered object keys', async () => {
  const { root, board, file } = await fixture(), previous = path.join(root, 'prior.json');
  const frame = { id: '01B', sourceState: { place: '左侧', roof: '完整' }, camera: '全景', cue: '切近景。' };
  Object.assign(board.shots[0], { additionalFrames: [frame] });
  await writeFile(previous, JSON.stringify(board));
  async function compare() {
    await writeFile(file, JSON.stringify(board));
    return (await checkStoryboardSources(file, root, previous)).transitionReview!;
  }
  frame.sourceState = { roof: '完整', place: '左侧' };
  assert.deepEqual(await compare(), []);
  frame.sourceState.roof = '受损';
  frame.camera = '反打';
  frame.cue = '切回原位。';
  const cuts = await compare();
  assert.deepEqual(cuts[0].reasons, ['01B 动作或运镜说明变化', '01B 场景或人物状态记录变化']);
  assert.deepEqual(cuts[1].reasons, [...cuts[0].reasons, '转场文字变化']);
  assert.equal(cuts[1].previousTransition, '切近景。');
  frame.id = '02';
  await assert.rejects(compare(), /Duplicate shot ID/);
});

test('dialogue style lint catches telegraph 4-period summaries, translationese, stage readouts and quote-free walls', async () => {
  const stiffBoard = {
    shots: [
      { id: '01', narration: 'RE 0，帝国篇原著解说。' },
      {
        id: '02',
        narration: '埃布尔问的竟然是坦萨。昴想起那个穿和服的鹿人女孩。昨天在天守阁，今天在客栈，他都见过她。埃布尔认定，策划这场袭击的人就是她。',
      },
      { id: '03', narration: '如果坦萨不出来的话，埃布尔就会对少年进行审问。毫无疑问，少年被恐惧所支配。' },
      { id: '04', narration: '米迪娅姆站在原地。埃布尔抬起了手。' },
      { id: '05', narration: '街道尽头还是没有动静。' },
      { id: '06', narration: '众人都屏住了呼吸。' },
    ],
  };
  const lint = lintNarration(stiffBoard);
  assert.equal(lint.passed, false);
  const byId = new Map(lint.issues.map(item => [item.id, item.codes]));
  assert.deepEqual(byId.get('02'), ['telegraph-summary']);
  assert.deepEqual(byId.get('03'), ['translationese']);
  assert.deepEqual(byId.get('04'), ['stage-readout']);
  assert.deepEqual(byId.get('06'), ['narrator-monologue-streak']);

  const polishedBoard = {
    shots: [
      { id: '01', narration: 'RE 0，帝国篇原著解说。' },
      { id: '02', narration: '埃布尔追问的居然是坦萨——那个在天守阁和客栈都一脸镇定的鹿人女孩，在他眼里正是袭击的主谋。' },
      { id: '03', narration: '少年喉头一紧：「我什么都不知道！」' },
    ],
  };
  assert.equal(lintNarration(polishedBoard).passed, true);
});

test('highlights contract enforces 3-beat setup->climax order, active impact framing, concise climax narration and --strict-craft', async () => {
  const { root, board, file } = await fixture();
  const bindHashes = () => {
    for (const s of board.shots) {
      s.sourceReview.checkedNarrationSha256 = textHash(s.narration);
      s.sourceReview.checkedFrameDescriptionSha256 = textHash(s.frameDescription);
    }
  };

  // Strict craft fails when highlights are missing or narration is stiff.
  board.shots[0].narration = '如果他不退后的话，就会进行反击。';
  bindHashes();
  await writeFile(file, JSON.stringify(board));
  const missingStrict = await checkStoryboardSources(file, root, undefined, [], { strictCraft: true });
  assert.equal(missingStrict.valid, false);
  assert.deepEqual(missingStrict.issues.map(i => i.scope), ['visualDesign.highlights', 'dialogueStyle:01']);

  // Bad highlight: setup === climax, gentle zoom frameDescription, and >48-char narrator exposition on climax.
  board.shots[0].narration = '对手的指尖已经逼到喉前。';
  board.shots[1].narration = '因为之前在沙之塔亲眼见过那种不可思议的短距离移动能力，所以昴立刻意识到眼前这个看似无邪的小女孩其实拥有惊人的速度与怪力。';
  board.shots[1].frameDescription = '镜头轻轻推进，平稳横移到两人的手之间。';
  bindHashes();
  Object.assign(board, {
    visualDesign: {
      highlights: [{
        id: 'hl-01',
        character: '路伊',
        setupShotId: '02',
        climaxShotId: '02',
        cameraContrast: '平视中景',
        impactMoment: '挡住手指',
        audioPunctuation: '配乐继续',
      }],
    },
  });
  await writeFile(file, JSON.stringify(board));
  const badOrder = await checkStoryboardSources(file, root, undefined, [], { strictCraft: true });
  assert.equal(badOrder.valid, false);
  assert.match(badOrder.issues[0]!.message, /蓄势镜.*之前/);

  (board as any).visualDesign.highlights[0].setupShotId = '01';
  await writeFile(file, JSON.stringify(board));
  const lazyClimax = await checkStoryboardSources(file, root, undefined, [], { strictCraft: true });
  assert.equal(lazyClimax.valid, false);
  assert.equal(lazyClimax.issues.length, 2);
  assert.match(lazyClimax.issues[0]!.message, /慢推\/微移/);
  assert.match(lazyClimax.issues[1]!.message, /解释性旁白达.*上限 48 字/);

  // Fix climax shot: sharp framing + punchy narration + embedded hand chirality check.
  board.shots[1].narration = '一只小手抢先按住少年额头——「到此为止！」';
  board.shots[1].frameDescription = '贴地大仰角急推！路伊左掌按住少年额头瞬停，气浪掀飞石板碎屑。';
  bindHashes();
  (board as any).visualDesign.handChecks = [{
    shotId: '02',
    character: '路伊',
    side: 'left',
    extensionDir: 'right',
    facingCamera: 'palm',
    thumbSide: 'up',
    pose: 'support',
    reviewed: true,
  }];
  await writeFile(file, JSON.stringify(board));
  const passed = await checkStoryboardSources(file, root, undefined, [], { strictCraft: true });
  assert.equal(passed.valid, true);
  assert.equal(passed.handChecksVerified, 1);
  assert.equal(passed.highlightReview?.length, 1);

  const script = fileURLToPath(new URL('./check-storyboard-sources.ts', import.meta.url));
  const cli = spawnSync(process.execPath, ['--import', 'tsx', script, file, '--root', root, '--strict-craft'], { encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
});
