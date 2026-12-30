import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { castInventory, checkCastReview } from './check-cast-review.js';

async function fixture(t: TestContext) {
  const dir = await mkdtemp(path.join(tmpdir(), 'cast-review-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const board = path.join(dir, 'board.json'), reference = path.join(dir, 'setting.webp');
  const shots = [{ id: '20', art: 'front.png', additionalFrames: [
    { id: '20B', image: 'side.png' }, { id: '20a', position: 'before', art: 'front.png' },
  ] }, { id: '21', art: 'gate.png', narration: '提到画外的人' }];
  for (const name of ['setting.webp', 'front.png', 'side.png', 'gate.png']) await writeFile(path.join(dir, name), name);
  await writeFile(board, JSON.stringify({ shots }));
  const inventory = await castInventory(board, reference);
  const marks = structuredClone(inventory);
  marks.frames.forEach((frame, i) => frame.status = ['visible', 'visible', 'partial', 'absent'][i]);
  return { dir, board, reference, shots, inventory, marks };
}

test('cast inventory preserves display order and separately checks reused art and partial appearances', async t => {
  const { inventory, marks } = await fixture(t);
  assert.deepEqual(inventory.frames.map(f => f.id), ['20a', '20', '20B', '21']);
  assert.equal(inventory.frames[0].sha256, inventory.frames[1].sha256);
  const ok = checkCastReview(inventory, marks);
  assert.ok(ok.complete);
  assert.deepEqual(ok.visible, ['20a', '20']);
  assert.deepEqual(ok.partial, ['20B']);
  assert.deepEqual(ok.absent, ['21']);
  marks.frames.splice(2, 1);
  marks.frames[0].status = 'revise';
  marks.frames[2].id = 'old';
  const result = checkCastReview(inventory, marks);
  assert.equal(result.complete, false);
  assert.deepEqual(result.missing, ['20B', '21']);
  assert.deepEqual(result.removed, ['old']);
  assert.deepEqual(result.revise, ['20a']);
  marks.frames.push(marks.frames[0]);
  assert.throws(() => checkCastReview(inventory, marks), /重复镜号/);
});

test('changing a picture invalidates every reuse, a changed reference invalidates all marks', async t => {
  const { dir, board, reference, marks, shots } = await fixture(t);
  await writeFile(path.join(dir, 'front.png'), 'redrawn');
  const current = await castInventory(board, reference);
  assert.deepEqual(checkCastReview(current, marks).changed, ['20a', '20']);
  await writeFile(reference, 'new outfit');
  const result = checkCastReview(await castInventory(board, reference), marks);
  assert.ok(!result.complete && result.referenceChanged);
  assert.deepEqual(result.changed, ['20a', '20', '20B', '21']);
  await writeFile(board, JSON.stringify({ shots: [{ ...shots[0], artSha256: marks.frames[1].sha256 }] }));
  await assert.rejects(castInventory(board, reference), /20 镜.*哈希/);
});

test('release manifest rechecks the actual replacements and gives each sampled pose a stable ID', async t => {
  const { dir, board, reference, marks } = await fixture(t);
  const [, front, side, gate] = marks.frames;
  const sample = { path: front.art, sha256: front.sha256, local: 3 };
  const shots = [
    { id: '20', source: gate.art, sha256: gate.sha256, frames: [sample] },
    { id: '21', source: gate.art, sha256: gate.sha256, frame: 30, count: 20,
      frames: [{ path: side.art, sha256: side.sha256, frame: 31 }, { ...sample, frame: 33 }] },
  ];
  await writeFile(board, JSON.stringify({ frameCount: 3, shots }));
  const inventory = await castInventory(board, reference, true);
  assert.deepEqual(inventory.frames.map(f => f.id), ['20', '20@3', '21', '21@1', '21@3']);
  const diff = checkCastReview(inventory, marks);
  assert.deepEqual(diff.changed, ['20']);
  assert.deepEqual(diff.missing, ['20@3', '21@1', '21@3']);
  assert.deepEqual(diff.removed, ['20a', '20B']);
  assert.deepEqual(diff.absent, ['21']);
  const cli = fileURLToPath(new URL('./check-cast-review.ts', import.meta.url));
  const result = spawnSync(process.execPath, ['--import', 'tsx', cli, '--manifest', board, reference], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), inventory);
  await writeFile(path.join(dir, side.art), 'different animation');
  await assert.rejects(castInventory(board, reference, true), /21@1.*清单哈希/);
  await writeFile(path.join(dir, gate.art), 'different main art');
  await assert.rejects(castInventory(board, reference, true), /20 镜.*清单哈希/);
});

test('release manifest rejects incomplete or conflicting frame records', async t => {
  const { board, reference, marks } = await fixture(t);
  const [{ art, sha256 }] = marks.frames;
  const sample = { path: art, sha256, local: 2, frame: 12 };
  async function check(frames: unknown[], frameCount = frames.length) {
    const shot = { id: '20', frame: 10, count: 5, source: art, sha256, frames };
    await writeFile(board, JSON.stringify({ frameCount, shots: [shot] }));
    return castInventory(board, reference, true);
  }
  await assert.rejects(check([], 1), /frameCount/);
  await assert.rejects(check([sample, sample]), /重复/);
  await assert.rejects(check([{ ...sample, sha256: undefined }]), /sha256/);
  await assert.rejects(check([{ ...sample, frame: 13 }]), /帧号不符/);
  await assert.rejects(check([{ ...sample, frame: 15, local: 5 }]), /超出/);
  await assert.rejects(check([{ ...sample, frame: undefined, local: undefined }]), /缺镜内帧号/);
});

test('cast CLI distinguishes an unfilled sheet from reviewed coverage and malformed evidence', async t => {
  const { dir, board, reference, marks } = await fixture(t);
  const cli = fileURLToPath(new URL('./check-cast-review.ts', import.meta.url));
  const run = (...args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', cli, board, reference, ...args], { encoding: 'utf8' });
  const file = path.join(dir, 'marks.json');
  const draft = run();
  assert.equal(draft.status, 0, draft.stderr);
  await writeFile(file, draft.stdout);
  const pending = run(file);
  assert.equal(pending.status, 2, pending.stderr);
  assert.equal(JSON.parse(pending.stdout).pending.length, 4);
  await writeFile(file, JSON.stringify(marks));
  const done = run(file);
  assert.equal(done.status, 0, done.stderr);
  assert.equal(JSON.parse(done.stdout).complete, true);
  marks.frames[0].status = 'typo';
  await writeFile(file, JSON.stringify(marks));
  assert.equal(run(file).status, 1);
});
