import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkStoryboardSources, textHash } from './check-storyboard-sources.js';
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
  assert.equal(f.board.shots[0].sourceNotes, 'Existing notes retained');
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
