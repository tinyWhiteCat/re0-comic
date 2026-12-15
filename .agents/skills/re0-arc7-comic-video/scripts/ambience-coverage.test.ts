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
