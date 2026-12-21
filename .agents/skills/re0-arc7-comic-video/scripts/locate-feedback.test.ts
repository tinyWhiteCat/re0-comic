import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { locateFeedback, parseCuts } from './locate-feedback.js';

async function fixture(t: TestContext, data: unknown) {
  const dir = await mkdtemp(path.join(tmpdir(), 're0-feedback-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, '画面 清单.json');
  await writeFile(file, JSON.stringify(data));
  return file;
}

const segments = [
  { id: '20', f: 0, end: 24, a: 1.3, b: 1.05 },
  { id: '21', f: 24, end: 48 },
  { id: '22a', f: 48, end: 70 },
];

test('locates the displayed frame, including the exact cut and both ends', async t => {
  const file = await fixture(t, { segments });
  const report = await locateFeedback(file, 'V1', ['00:00.999', '0:01', '0:02.9'], 24, 'A'.repeat(64));
  assert.equal(report.file, file);
  assert.equal(report.version, 'V1');
  assert.match(report.sha256, /^[a-f0-9]{64}$/);
  assert.equal(report.totalFrames, 70);
  assert.deepEqual(report.expectedVideo, { fps: 24, totalFrames: 70, sha256: 'a'.repeat(64) });
  assert.deepEqual(report.matches.map(m => [m.frame, m.previous?.id, m.current.id, m.next?.id]), [
    [23, undefined, '20', '21'], [24, '20', '21', '22a'], [69, '21', '22a', undefined],
  ]);
  assert.equal(report.matches[0].current.maxZoom, 1.3);
  assert.equal(report.matches[2].current.shotId, undefined);
  assert.deepEqual(report.frames.filter(f => f.purpose.startsWith('V1 0:01 ')).map(f => f.frame), [23, 24, 47, 48]);
});

test('tracks repeated artwork across camera moves and cuts without hiding the next pose', async t => {
  const frames = [
    { id: '39a', f: 0, end: 30, z0: 1.05, z1: 1.2 },
    { id: '39a', f: 30, end: 48, maxZoom: 1.25 },
    { id: '39', f: 48, end: 60 }, { id: '39a', f: 60, end: 70 },
  ];
  const file = await fixture(t, { fps: 24, shots: [{ id: '39', f0: 0, f1: 70, frames }] });
  const report = await locateFeedback(file, 'V2', ['0:01']);
  const [hit] = report.matches;
  assert.equal(hit.current.shotId, '39');
  assert.equal(hit.current.id, '39a');
  assert.equal(hit.next?.id, '39');
  assert.deepEqual(hit.sameArt.map(c => c.startFrame), [30, 60]);
  assert.deepEqual(parseCuts({ fps: 24, list: frames }).cuts.map(c => c.maxZoom), [1.2, 1.25, undefined, undefined]);
  assert.throws(() => parseCuts({ fps: 24, shots: [{ id: '39', f0: 0, f1: 69, frames }] }), /镜内画段/);
});

test('prefers visualShots to speech timing and keeps an explicit art key', () => {
  const shots = [{ id: '04', startFrame: 0, endFrame: 10, art: '04a' }];
  const visualShots = [{ id: '05', startFrame: 0, endFrame: 10 }];
  assert.equal(parseCuts({ shots, visualShots }, 24).cuts[0].id, '05');
  const [c] = parseCuts({ shots }, 24).cuts;
  assert.deepEqual([c.shotId, c.id], ['04', '04a']);
  assert.throws(() => parseCuts({ shots: [{ ...shots[0], words: [] }] }, 24), /配音/);
});

test('fails on missing timing, invalid ranges, conflicting rates or out-of-bounds feedback', async t => {
  assert.throws(() => parseCuts({ segments }), /--fps/);
  assert.throws(() => parseCuts({ segments, fps: 24 }, 25), /帧率/);
  assert.throws(() => parseCuts({ segments, frames: 71 }, 24), /总帧数/);
  assert.throws(() => parseCuts({ segments, list: segments }, 24), /多份/);
  assert.throws(() => parseCuts({ list: [{ ...segments[0], b: undefined }] }, 24), /缩放/);
  for (const f of [23, 25, 48]) {
    assert.throws(() => parseCuts({ list: [segments[0], { ...segments[1], f }] }, 24), /画段/);
  }
  const file = await fixture(t, { segments, fps: 24, version: 'V1' });
  await assert.rejects(locateFeedback(file, ' ', ['0:00']), /版本/);
  await assert.rejects(locateFeedback(file, 'V2', ['0:00']), /版本 V1 不符/);
  await assert.rejects(locateFeedback(file, 'V1', ['0:00'], 24, 'abcd'), /SHA-256/);
  for (const time of ['00:03', '0:60', '00:01.2222', '00:-1', '1']) {
    await assert.rejects(locateFeedback(file, 'V1', [time]), /时码|超出/);
  }
});
