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

async function fixture(t: TestContext, moveRoof = false) {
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
    else if (moveRoof) data.fill(122, start, start + 8);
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
  const { dir, video } = await fixture(t, true);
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
  await assert.rejects(measure({ still: { wall: { rect: [1, 1, 0, 1], maxMae: 0 } } }));
  await assert.rejects(measure({ motion: { eye: { rect: [15, 8, 2, 8], minMae: 1 } } }), /超出视频/);
  await assert.rejects(measure({ frameCount: 1 }));
  await assert.rejects(measure({ frameCount: 5 }), /帧不全/);
});
