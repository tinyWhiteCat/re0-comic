import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkStillOrder } from './check-still-order.js';

const timeline = { fps: 24, frames: 144, shots: [
  { id: '45', startFrame: 0, frames: 101, parts: [
    { from: 0, to: 32, asset: '45a' }, { from: 32, to: 101, asset: '45' },
  ] },
  { id: '47', startFrame: 101, frames: 43 },
] };
const shots = { story: [{ id: '45', frames: 101, page: 46 }, { id: '47', frames: 43, page: 48 }] };
const art = { trace: [
  { id: '45', stills: [{ absolute: 31, asset: '45a' }, { absolute: 32, asset: '45' }] },
  { id: '47', stills: [{ absolute: 101, frame: 0, at: '00:04.208' }, { absolute: 143, frame: 42, at: '00:05.958' }] },
] };

test('chronological reading order includes the short insert, first frame and last visible frame', () => {
  const ok = checkStillOrder(timeline, shots, art);
  assert.equal(ok.checked, 4);
  assert.deepEqual(ok.issues, []);
  const legacy = { ...timeline, shots: timeline.shots.map(({ id, startFrame, frames }) => ({ id, frame: startFrame, count: frames })) };
  assert.ok(checkStillOrder(legacy, shots, art).passed);
  const reversed = structuredClone(art);
  reversed.trace[1].stills.reverse();
  const result = checkStillOrder(timeline, shots, reversed);
  assert.equal(result.passed, false);
  assert.match(result.issues[0], /第 47 镜.*48 页.*101 帧.*倒序.*143 帧/);
  assert.equal(reversed.trace[1].stills[0].absolute, 143);
});

test('missed segments, duplicate frames, offsets and the exclusive end cannot hide behind sorted images', () => {
  const bad = { trace: [
    { id: '45', stills: [{ absolute: 32, asset: '45a' }, { absolute: 32, asset: '45' }] },
    { id: '47', stills: [{ absolute: 100 }, { absolute: 101, frame: 1, at: '00:00.000' }, { absolute: 144 }] },
  ] };
  const { issues } = checkStillOrder(timeline, shots, bad);
  assert.equal(issues.filter(m => m.includes('越界')).length, 2);
  for (const word of ['漏选 45a', '重复', '分段不符', '镜内帧号', '00:04.208']) assert.ok(issues.some(m => m.includes(word)));
});

test('rejects shot omissions, order drift and stale durations', () => {
  const run = (input: unknown) => checkStillOrder(timeline, input, art).issues.join('\n');
  assert.match(run({ story: shots.story.slice(0, 1) }), /镜数/);
  assert.match(run({ story: [...shots.story].reverse() }), /镜号或顺序/);
  const bad = run({ story: [shots.story[0], { id: '47', frames: 45, page: 4 }] });
  assert.match(bad, /帧数/);
  assert.match(bad, /页序/);
  assert.throws(() => checkStillOrder(timeline, shots, { trace: [{ id: '45', stills: [{ absolute: 1.5 }] }] }));
});

test('CLI reports inversions without sorting or rewriting the input files', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'still-order-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const files = ['timeline', 'shots', 'art'].map(name => path.join(dir, name + '.json'));
  await Promise.all([timeline, shots, art].map((v, i) => writeFile(files[i], JSON.stringify(v))));
  const run = () => spawnSync(process.execPath, ['--import', 'tsx',
    fileURLToPath(new URL('./check-still-order.ts', import.meta.url)), ...files], { encoding: 'utf8' });
  assert.equal(run().status, 0);
  const reversed = structuredClone(art);
  reversed.trace[0].stills.reverse();
  await writeFile(files[2], JSON.stringify(reversed));
  assert.equal(run().status, 2);
  assert.equal(await readFile(files[2], 'utf8'), JSON.stringify(reversed));
  await writeFile(files[2], '{}');
  assert.equal(run().status, 1);
});
