import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkLockedShot } from './check-locked-shot.js';

const plan = {
  startFrame: 1, frameCount: 3,
  still: { wall: { rect: [0, 0, 8, 16], maxMae: 0 }, roof: { rect: [8, 0, 8, 8], maxMae: 1 } },
  motion: { cheek: { rect: [8, 8, 8, 8], minMae: 10 } },
};

async function fixture(t: TestContext, roof: 'still' | 'shift' | 'blur' = 'still') {
  const dir = await mkdtemp(path.join(tmpdir(), 're0-locked-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'locked shot.mkv');
  // Frames 1 and 3 match. On frame 2, half the cheek changes by 20 levels.
  // Frames 0 and 4 differ completely, so either off-by-one would fail.
  const data = Buffer.alloc(16 * 16 * 5, 255);
  data.fill(100, 256, 4 * 256);
  for (let y = 0; y < 16; y++) {
    const start = 2 * 256 + y * 16 + 8;
    if (y >= 8) data.fill(y < 12 ? 80 : 120, start, start + 4);
    else if (roof === 'shift') data.fill(122, start, start + 8);
    else if (roof === 'blur') {
      // The roof keeps the same mean, but its checkerboard contrast halves for one frame.
      for (let x = 0; x < 8; x++) {
        const sign = (x + y) % 2 ? 1 : -1;
        data[start + x - 256] = data[start + x + 256] = 100 + 2 * sign;
        data[start + x] = 100 + sign;
      }
    }
  }
  execFileSync('ffmpeg', [
    '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', '16x16', '-i', 'pipe:0', '-c:v', 'ffv1', video,
  ], { input: data });
  return { dir, video };
}

test('measures the intermediate action against the first selected frame, including the lower-right edge', async t => {
  const { video } = await fixture(t);
  const result = await checkLockedShot(video, plan);
  assert.equal(result.passed, true);
  assert.equal(result.still.wall.peakMae, 0);
  assert.deepEqual(result.motion.cheek, { ...plan.motion.cheek, peakMae: 10, peakFrame: 2, passed: true });
});

test('a moving background fails the CLI even with a moving subject and matching endpoints', async t => {
  const { dir, video } = await fixture(t, 'shift');
  const file = path.join(dir, 'areas.json');
  await writeFile(file, JSON.stringify(plan));
  const script = fileURLToPath(new URL('./check-locked-shot.ts', import.meta.url));
  const run = spawnSync(process.execPath, ['--import', 'tsx', script, video, file], { encoding: 'utf8' });
  assert.equal(run.status, 1, run.stderr);
  const report = JSON.parse(run.stdout);
  assert.equal(report.passed, false);
  assert.equal(report.still.wall.passed, true);
  assert.deepEqual(report.still.roof, { ...plan.still.roof, peakMae: 22, peakFrame: 2, passed: false });
  assert.equal(report.motion.cheek.passed, true);
});

test('a brief loss of texture can pass MAE but fail an opt-in edge check', async t => {
  const { video } = await fixture(t, 'blur');
  const baseline = await checkLockedShot(video, plan);
  assert.equal(baseline.passed, true);
  assert.equal(baseline.still.roof.peakMae, 1);
  const result = await checkLockedShot(video, {
    ...plan, still: {
      roof: { ...plan.still.roof, minEdgeRatio: 0.8 },
      limit: { ...plan.still.roof, minEdgeRatio: 0.5 },
      flat: { ...plan.still.wall, minEdgeRatio: 0.5 },
    },
  });
  assert.deepEqual(result.still.roof.edges, {
    weakest: 2, strongest: 4, weakestFrame: 2, strongestFrame: 1, ratio: 0.5,
  });
  assert.equal(result.still.roof.passed, false);
  assert.equal(result.still.limit.passed, true);
  assert.equal(result.still.flat.edges?.ratio, 0);
  assert.equal(result.still.flat.passed, false);
  assert.equal(result.motion.cheek.passed, true);
  assert.equal(result.passed, false);

  // An action may open on the blurred plate and only restore the sharp background at the end.
  const restored = await checkLockedShot(video, {
    ...plan, startFrame: 2, frameCount: 2,
    still: { roof: { ...plan.still.roof, minEdgeRatio: 0.8 } },
  });
  assert.equal(restored.passed, false);
  assert.equal(restored.still.roof.edges?.weakestFrame, 2);
  assert.equal(restored.still.roof.edges?.strongestFrame, 3);
});

test('a frozen subject fails even when the static regions pass', async t => {
  const { video } = await fixture(t);
  const result = await checkLockedShot(video, { ...plan, motion: { eye: { rect: [12, 8, 4, 8], minMae: 1 } } });
  assert.equal(result.passed, false);
  assert.equal(result.motion.eye.peakMae, 0);
  assert.equal(result.motion.eye.passed, false);
  assert.equal(result.still.roof.passed, true);
});

test('rejects absent controls, implicit thresholds, bad rectangles and truncated intervals', async t => {
  const { video } = await fixture(t);
  const measure = (changes: object) => checkLockedShot(video, { ...plan, ...changes });
  await assert.rejects(measure({ still: {} }), /静止区/);
  await assert.rejects(measure({ motion: {} }), /动作区/);
  await assert.rejects(measure({ motion: { eye: { rect: [4, 4, 1, 1] } } }), /minMae/);
  await assert.rejects(measure({ still: { wall: { rect: [4, 4, 1, 1] } } }), /maxMae/);
  for (const minEdgeRatio of [0, 1.01]) {
    await assert.rejects(measure({ still: { roof: { ...plan.still.roof, minEdgeRatio } } }), /minEdgeRatio/);
  }
  await assert.rejects(measure({ still: { wall: { rect: [1, 1, 0, 1], maxMae: 0 } } }));
  await assert.rejects(measure({ motion: { eye: { rect: [15, 8, 2, 8], minMae: 1 } } }), /超出视频/);
  await assert.rejects(measure({ frameCount: 1 }));
  await assert.rejects(measure({ frameCount: 5 }), /帧不全/);
});

test('a continuous drift and a jump can have the same endpoints and both pass a first-frame check', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 're0-drift-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'drift.mkv');
  const offsets = [0, 1, 2, 3, 4, 0, 0, 0, 4, 4];
  const data = Buffer.alloc(offsets.length * 32 * 32);
  for (const [frame, offset] of offsets.entries()) {
    for (let y = 4; y < 28; y++) for (let x = 4; x < 24; x++) {
      data[frame * 1024 + y * 32 + x + offset] = (x * 41 + y * y + x * y) % 251;
    }
  }
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', '32x32', '-i', 'pipe:0',
    '-c:v', 'ffv1', video], { input: data });
  const tip = { rect: [10, 10, 10, 10], minMae: 10, minEdgeRatio: 0.5 };
  const trial = { frameCount: 5, still: { border: { rect: [0, 0, 4, 32], maxMae: 0 } } };
  const measure = (startFrame: number, step?: object) => checkLockedShot(video, {
    ...trial, startFrame, motion: { tip: { ...tip, step } },
  });
  const limit = { radius: 6, maxStepPx: 1 };
  assert.ok((await measure(5)).passed);
  const smooth = await measure(0, limit);
  assert.ok(smooth.passed);
  assert.equal(smooth.motion.tip.displacement?.peak?.px, 1);
  const jump = await measure(5, limit);
  assert.equal(jump.passed, false);
  assert.deepEqual(jump.motion.tip.displacement?.peak, { dx: 4, dy: 0, px: 4, residualMae: 0, frame: 8 });
  await assert.rejects(measure(0, { ...limit, radius: 11 }), /搜索范围/);
  await assert.rejects(measure(0, { ...limit, radius: 1 }), /搜索半径/);
});

test('flat or repeating texture cannot establish a step, and motion can independently lose sharpness', async t => {
  const { video } = await fixture(t, 'blur');
  const step = { radius: 1, maxStepPx: 0.5 };
  const result = await checkLockedShot(video, { ...plan, still: { wall: plan.still.wall }, motion: {
    flat: { rect: [9, 9, 4, 4], minMae: 1, step },
    stripes: { rect: [9, 1, 4, 4], minMae: 1, step },
    faded: { rect: [9, 1, 4, 4], minMae: 1, minEdgeRatio: 0.8 },
  } });
  for (const area of Object.values(result.motion)) assert.equal(area.passed, false);
  assert.equal(result.motion.flat.displacement?.ambiguousFrame, 2);
  assert.equal(result.motion.stripes.displacement?.ambiguousFrame, 2);
  assert.equal(result.motion.faded.edges?.weakestFrame, 2);
  assert.equal(result.motion.faded.edges?.ratio, 0.5);
});
