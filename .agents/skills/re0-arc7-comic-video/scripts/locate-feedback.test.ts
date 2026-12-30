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

test('reads film/timeline.json shot counts, independently of subtitle timing', () => {
  const first = { id: '22A', frame: 0, count: 12, cues: [{ head: 1, exit: 14 }] };
  const second = { id: '22B', frame: 12, count: 5, art: 'standing.png' };
  const read = (changes: object = {}) => parseCuts({ fps: 24, frames: 17, shots: [first, { ...second, ...changes }] });
  assert.deepEqual(read().cuts.map(c => [c.shotId, c.id, c.startFrame, c.endFrame]), [
    ['22A', '22A', 0, 12], ['22B', 'standing.png', 12, 17],
  ]);
  assert.throws(() => read({ count: 0 }), /count/);
  assert.throws(() => read({ count: 1.5 }), /count/);
  assert.throws(() => read({ frame: 11 }), /重叠/);
  assert.throws(() => read({ count: 4 }), /总帧数/);
  assert.throws(() => read({ id: '22A' }), /重复镜号/);
  assert.throws(() => read({ shotId: '22' }), /shotId/);
  assert.throws(() => read({ words: [] }), /配音/);
});

test('finds a retimed shot without transferring feedback timestamps or frame requests to the new edit', async t => {
  const file = await fixture(t, { fps: 24, frames: 12708, shots: [
    { id: '40', frame: 0, count: 12384 }, { id: '41', frame: 12384, count: 324 },
  ] });
  const next = await fixture(t, { version: 'V11', fps: 24, shots: [
    { id: '39', frame: 0, count: 12994 }, { id: '41', frame: 12994, count: 324 },
  ] });
  const target = { file: next, version: 'V11' };
  const locate = (options = {}) => locateFeedback(file, 'V6', ['08:43'], 24, undefined, undefined, { ...target, ...options });
  const report = await locate();
  assert.ok('target' in report);
  assert.deepEqual(report.target.matches, [{
    time: '08:43', shotId: '41', startFrame: 12994, endFrame: 13318, startTime: '09:01.417', endTime: '09:14.917',
  }]);
  assert.equal(report.expectedVideo.totalFrames, 12708);
  assert.ok(report.frames.every(f => f.frame < 12708));
  assert.equal((await locateFeedback(next, 'V11', ['08:43'])).matches[0].current.shotId, '39');
  await locate({ cutsSha256: report.target.sha256 });
  await assert.rejects(locate({ cutsSha256: report.sha256 }), /切镜表 SHA-256/);
  await assert.rejects(locate({ version: 'V10' }), /版本 V11 不符/);
  await assert.rejects(locate({ fps: 25 }), /帧率/);
});

test('a shared shot number cannot link timelines that declare different episodes', async t => {
  const timeline = { fps: 24, shots: [{ id: '01', frame: 0, count: 24 }] };
  const file = await fixture(t, { ...timeline, episode: 'chapter070-section92' });
  const next = async (episode?: string) => locateFeedback(file, 'V1', ['00:00'], undefined, undefined, undefined,
    { file: await fixture(t, { ...timeline, episode }), version: 'V2' });
  await assert.rejects(next('chapter070-section93'), /节号不符/);
  for (const episode of ['chapter070-section92', undefined]) {
    const report = await next(episode);
    assert.ok('target' in report && report.target.matches[0].shotId === '01');
  }
});

test('groups consecutive panels, never infers a shot from an art ID or picks between replays', async t => {
  const file = await fixture(t, { fps: 24, segments: segments.map((s, i) => ({ ...s, shotId: [undefined, '21', '22'][i] })) });
  const target = await fixture(t, { segments: segments.map((s, i) => ({ ...s, shotId: ['20', '21', '21'][i] })) });
  const replay = await fixture(t, { segments: segments.map((s, i) => ({ ...s, shotId: ['21', '22', '21'][i] })) });
  async function compare(source: string, next: string) {
    const report = await locateFeedback(source, 'V1', ['0:00', '0:01', '0:02'], 24, undefined, undefined,
      { file: next, version: 'V2', fps: 25 });
    assert.ok('target' in report);
    return report.target.matches;
  }
  const [first, second, third] = await compare(file, target);
  assert.deepEqual(first, { time: '0:00', issue: '反馈画段缺少镜号。' });
  assert.deepEqual(second, { time: '0:01', shotId: '21', startFrame: 24, endFrame: 70, startTime: '00:00.960', endTime: '00:02.800' });
  assert.ok('issue' in third && !('startFrame' in third));
  assert.ok('issue' in (await compare(file, replay))[1]);
  assert.ok('issue' in (await compare(replay, target))[0]);
});

test('locates counted video shots at exact cuts without treating speech as video', async t => {
  const shots = [
    { id: '22', frame: 0, count: 24, chars: [], videoSource: 'parts/22.mp4', art: '22a', maxZoom: 1.1,
      drawings: [{ key: 'arm' }, { key: 'sword' }] },
    { id: '23', frame: 24, count: 12 },
    { id: '24', frame: 36, frames: 12 },
  ];
  const file = await fixture(t, { fps: 24, frames: 48, shots });
  const { matches, note } = await locateFeedback(file, 'V6', ['0:00.999', '0:01', '0:01.500']);
  assert.deepEqual(matches.map(m => [m.frame, m.current.shotId, m.current.id]), [
    [23, '22', '22a'], [24, '23', '23'], [36, '24', '24'],
  ]);
  assert.equal(matches[0].current.maxZoom, 1.1);
  assert.equal(matches[0].current.drawingCount, 2);
  assert.equal(matches[1].current.drawingCount, undefined);
  assert.match(note, /素材数.*镜内换图/);
  for (const videoSource of [undefined, ' ', 42]) {
    assert.throws(() => parseCuts({ shots: [{ ...shots[0], videoSource }] }, 24), /配音/);
  }
});

test('checks all frame aliases and requires a complete shot range', () => {
  const read = (fields: object) => parseCuts({ shots: [{ id: '01', frame: 0, count: 5, ...fields }] }, 24);
  assert.equal(read({ startFrame: 0, endFrame: 5, frames: 5 }).frames, 5);
  for (const bad of [{ frames: 4 }, { startFrame: 1, endFrame: 6 }, { endFrame: 6 }, { count: undefined }]) {
    assert.throws(() => read(bad), /帧数/);
  }
  for (const count of [0, -1, 1.5, '5']) assert.throws(() => read({ count }), /count/);
});

const scene = {
  id: '45', visualId: '45-0', frame: 0, endFrame: 24, art: 'grip.png', sha256: 'a'.repeat(64),
  keys: [[1, 50, 50], [1.3, 45, 70], [1.1, 50, 60]],
};

test('locates poses by artwork across filenames, shot boundaries, and a replay', async t => {
  const row = (shot: string, pose: string, start: number, art: string, digit: string) => ({
    ...scene, id: shot, visualId: pose, frame: start, endFrame: start + 24, art, sha256: digit.repeat(64),
  });
  const file = await fixture(t, { fps: 24, frames: 144, scenes: [
    scene,
    row('45', '45-1', 24, 'lion.png', 'b'), row('46', '46-0', 48, 'lion-copy.png', 'B'),
    row('46', '46-1', 72, 'grip-copy.png', 'a'), row('46', '46-2', 96, 'throw.png', 'c'),
    row('58', '58-1', 120, 'throw.png', 'c'),
  ] });
  const report = await locateFeedback(file, 'V3', ['00:01', '00:03', '00:04']);
  const [lion, grip, release] = report.matches;
  assert.equal(lion.next?.visualId, '46-1');
  assert.equal(grip.previous?.visualId, '46-0');
  assert.equal(grip.current.shotId, '46');
  assert.equal(grip.current.id, 'grip-copy.png');
  assert.equal(grip.current.maxZoom, 1.3);
  assert.deepEqual(grip.sameArt.map(c => c.visualId), ['45-0']);
  assert.deepEqual(release.sameArt.map(c => c.visualId), ['58-1']);
  assert.ok(report.frames.some(f => f.frame === 120 && f.purpose.includes('复用 58-1')));
  assert.equal(release.next, null);
});

test('checks the cut list fingerprint even when two edits have identical timing and no version field', async t => {
  const file = await fixture(t, { fps: 24, scenes: [scene] });
  const { sha256 } = await locateFeedback(file, 'V2', ['00:00']);
  await locateFeedback(file, 'V2', ['00:00'], 24, undefined, sha256.toUpperCase());
  await writeFile(file, JSON.stringify({ fps: 24, scenes: [{ ...scene, sha256: 'c'.repeat(64) }] }));
  await assert.rejects(locateFeedback(file, 'V2', ['00:00'], 24, undefined, sha256), /切镜表 SHA-256/);
});

test('rejects conflicting artwork, duplicate scene IDs, and the wrong camera key format', () => {
  const next = { ...scene, visualId: '45-1', frame: 24, endFrame: 48 };
  const pair = (changes: object) => parseCuts({ scenes: [scene, { ...next, ...changes }] }, 24);
  assert.throws(() => pair({ visualId: scene.visualId }), /重复画段/);
  assert.throws(() => pair({ art: './grip.png', sha256: 'b'.repeat(64) }), /多个 SHA-256/);
  assert.throws(() => pair({ keys: [[0, 1, 0.5, 0.5]] }), /keys/);
  assert.throws(() => pair({ sha256: 'not-a-hash' }), /sha256/);
  assert.throws(() => pair({ frame: 25 }), /缺帧/);
  assert.throws(() => parseCuts({ scenes: [scene], segments }, 24), /多份/);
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
