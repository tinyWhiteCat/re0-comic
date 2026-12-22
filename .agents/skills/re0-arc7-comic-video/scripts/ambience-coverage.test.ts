import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeAmbience } from './ambience-coverage.js';

const timeline = { fps: 24, duration: 10 };
const bed = (from: number, to: number, material = '气流') => ({ from, to, material });

test('57-A overlapping beds count once per material, including fades and nested intervals', () => {
  const input = { ...timeline, beds: [
    bed(8, 10), bed(2, 4), bed(1, 2), bed(1, 3, '人群'), { ...bed(0, 3), fadeIn: 0.5 }, bed(4, 6),
  ] };
  const original = structuredClone(input);
  assert.deepEqual(summarizeAmbience(input, timeline), {
    overall: { frames: 192, seconds: 8, percent: 80, longestRun: { startFrame: 0, endFrame: 144, seconds: 6 } },
    ...timeline, totalFrames: 240, byMaterial: [
      { material: '气流', beds: 5, frames: 192, seconds: 8, percent: 80 },
      { material: '人群', beds: 1, frames: 48, seconds: 2, percent: 20 },
    ],
  });
  assert.deepEqual(input, original);
});

test('count only frame timestamps inside [from, to) and tolerate floating-point noise', () => {
  const duration = 10 / 24;
  const input = { fps: 24, duration, beds: [
    bed(0.001, 0.049), bed(3 / 24 + 1e-12, 5 / 24 + 1e-12), bed(0.26, 0.27),
    bed(9 / 24, duration + 1e-12),
  ] };
  assert.deepEqual(summarizeAmbience(input, { duration: 0.416667 }).byMaterial,
    [{ material: '气流', beds: 4, frames: 4, seconds: 0.17, percent: 40 }]);
  assert.deepEqual(summarizeAmbience({ ...timeline, beds: [] }).byMaterial, []);
});

test('a continuous bed spans switches of source, overlaps and neighbouring frame ranges', () => {
  const beds = [bed(6, 10, 'room'), bed(2, 6, 'sea'), bed(0, 3, 'wind'), bed(1, 2, 'wind')];
  const { byMaterial, overall } = summarizeAmbience({ ...timeline, beds });
  assert.ok(byMaterial.every(s => s.percent < 50));
  assert.deepEqual(overall, { frames: 240, seconds: 10, percent: 100,
    longestRun: { startFrame: 0, endFrame: 240, seconds: 10 } });
  beds[0].from += 1 / timeline.fps;
  const gap = summarizeAmbience({ ...timeline, beds }).overall;
  assert.equal(gap.frames, 239);
  assert.deepEqual(gap.longestRun, { startFrame: 0, endFrame: 144, seconds: 6 });
});

test('skip empty display intervals and report the earliest longest run at its actual position', () => {
  const summary = (...beds: ReturnType<typeof bed>[]) => summarizeAmbience({ ...timeline, beds }).overall;
  assert.deepEqual(summary(), { frames: 0, seconds: 0, percent: 0, longestRun: null });
  assert.deepEqual(summary(bed(1.001, 1.002)), summary());
  const later = summary(bed(1, 2), bed(4, 6), bed(8, 10));
  assert.deepEqual(later.longestRun, { startFrame: 96, endFrame: 144, seconds: 2 });
  assert.equal(later.frames, 120);
});

test('reject invalid intervals, unknown material and inconsistent timelines', () => {
  const input = { ...timeline, beds: [bed(0, 1)] };
  for (const invalid of [bed(-1, 1), bed(1, 1), bed(2, 1), bed(0, 10.01), bed(0, Infinity), bed(0, 1, ' ')]) {
    assert.throws(() => summarizeAmbience({ ...timeline, beds: [invalid] }));
  }
  assert.throws(() => summarizeAmbience({ ...input, duration: 0.001 }), /全片帧数/);
  assert.throws(() => summarizeAmbience({ ...input, fps: 0 }));
  assert.throws(() => summarizeAmbience(input, { fps: 25 }), /帧率/);
  assert.throws(() => summarizeAmbience(input, { duration: 10 + 1 / 24 }), /全片帧数/);
});
