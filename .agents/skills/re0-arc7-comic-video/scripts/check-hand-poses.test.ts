import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { checkHandPoses } from './check-hand-poses.js';

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

function samplePng(width = 160, height = 120): Buffer {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      png.data[i] = x % 256;
      png.data[i + 1] = y % 256;
      png.data[i + 2] = 180;
      png.data[i + 3] = 255;
    }
  }
  return PNG.sync.write(png);
}

test('catches section 61 shot 39 and section 98 shot 07 reversed left-hand chirality (left arm right + thumb up + fingernails)', async () => {
  const reversed = await checkHandPoses([{
    shotId: '07',
    character: '塞西尔斯',
    side: 'left',
    extensionDir: 'right',
    facingCamera: 'back',
    thumbSide: 'up',
    pose: 'chop',
    reviewed: true,
  }]);
  assert.equal(reversed.passed, false);
  assert.deepEqual(reversed.issues.map(i => i.code), ['reversed-chirality']);
  assert.match(reversed.issues[0]!.message, /左手画反.*手背（指甲）.*拇指侧应在 down.*属于右手/);

  // Section 98 V3 fix: left arm extends right, palm faces camera, thumb tucked on upper/index side.
  const corrected = await checkHandPoses([{
    shotId: '07',
    character: '塞西尔斯',
    side: 'left',
    extensionDir: 'right',
    facingCamera: 'palm',
    thumbSide: 'up',
    pose: 'chop',
    reviewed: true,
  }]);
  assert.equal(corrected.passed, true);

  // Diagonal thumb reflection & backward-dislocated thumb checks.
  const diagonalReversed = await checkHandPoses([{
    shotId: '07B',
    character: '塞西尔斯',
    side: 'left',
    extensionDir: 'right',
    facingCamera: 'back',
    thumbSide: 'up-right',
    pose: 'chop',
    reviewed: true,
  }]);
  assert.equal(diagonalReversed.passed, false);
  assert.match(diagonalReversed.issues[0]!.message, /拇指侧应在 down-right/);

  const dislocated = await checkHandPoses([{
    shotId: '07C',
    character: '塞西尔斯',
    side: 'left',
    extensionDir: 'right',
    facingCamera: 'back',
    thumbSide: 'down-left',
    pose: 'chop',
    reviewed: true,
  }]);
  assert.equal(dislocated.passed, false);
  assert.ok(dislocated.issues.some(i => i.code === 'backward-thumb'));
});

test('catches section 93 shot 24A reversed forward sword grip and accepts corrected guard side', async () => {
  // Right hand at waist extending down-right, back of hand to camera => thumb is on up-right side.
  // If guard/blade exits to down-left (pinky side) while claiming forward grip, it fails.
  const badGrip = await checkHandPoses([{
    shotId: '24A',
    character: '亨克尔',
    side: 'right',
    extensionDir: 'down-right',
    facingCamera: 'back',
    thumbSide: 'up-right',
    pose: 'grip',
    grip: { style: 'forward', bladeDir: 'down-left', prop: '骑士长剑' },
    reviewed: true,
  }]);
  assert.equal(badGrip.passed, false);
  assert.deepEqual(badGrip.issues.map(i => i.code), ['reversed-grip']);

  const fixedGrip = await checkHandPoses([{
    shotId: '24A',
    character: '亨克尔',
    side: 'right',
    extensionDir: 'down-right',
    facingCamera: 'back',
    thumbSide: 'up-right',
    pose: 'grip',
    grip: { style: 'forward', bladeDir: 'up-right', prop: '骑士长剑' },
    reviewed: true,
  }]);
  assert.equal(fixedGrip.passed, true);
});

test('catches duplicate same-side hands on two-armed characters, missing fingers, and unreviewed poses', async () => {
  const report = await checkHandPoses([
    {
      shotId: '31',
      character: '坦萨',
      side: 'left',
      extensionDir: 'down-left',
      facingCamera: 'palm',
      thumbSide: 'up-left',
      pose: 'open',
      visibleFingers: 4,
      reviewed: true,
    },
    {
      shotId: '31',
      character: '坦萨',
      side: 'left',
      extensionDir: 'down-right',
      facingCamera: 'palm',
      thumbSide: 'up-right',
      pose: 'open',
      visibleFingers: 4,
      occludedFingers: 1,
      reviewed: false,
    },
  ]);
  assert.equal(report.passed, false);
  const codes = report.issues.map(i => i.code);
  assert.ok(codes.includes('duplicate-same-side'));
  assert.ok(codes.includes('finger-count'));
  assert.ok(codes.includes('missing-occlusion-reason'));
  assert.ok(codes.includes('unreviewed'));

  // Multi-arm character (Gustav) is allowed two left hands when multiArm: true.
  const gustav = await checkHandPoses([
    {
      shotId: '13', character: '古斯塔夫', side: 'left', multiArm: true,
      extensionDir: 'up', facingCamera: 'back', thumbSide: 'right', pose: 'fist', reviewed: true,
    },
    {
      shotId: '13', character: '古斯塔夫', side: 'left', multiArm: true,
      extensionDir: 'down-right', facingCamera: 'back', thumbSide: 'down-left', pose: 'support', reviewed: true,
    },
  ]);
  assert.equal(gustav.passed, true);
});

test('extracts 1:1 native PNG crops, verifies SHA-256, and exits 2 on CLI parity failure', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 're0-hands-'));
  dirs.push(dir);
  const pngBytes = samplePng(200, 150);
  const artSha256 = createHash('sha256').update(pngBytes).digest('hex');
  await writeFile(path.join(dir, '38.png'), pngBytes);

  const planFile = path.join(dir, 'hands.json');
  const outDir = path.join(dir, 'crops');
  await writeFile(planFile, JSON.stringify({
    episode: 'chapter070-section92',
    hands: [{
      shotId: '38',
      character: '普莉希拉',
      side: 'right',
      extensionDir: 'right',
      facingCamera: 'back',
      thumbSide: 'up',
      pose: 'grip',
      grip: { style: 'forward', bladeDir: 'right', prop: '阳剑 P03' },
      art: '38.png',
      artSha256,
      crop: [40, 30, 80, 64],
      reviewed: true,
    }],
  }));

  const script = fileURLToPath(new URL('./check-hand-poses.ts', import.meta.url));
  const ok = spawnSync(process.execPath, ['--import', 'tsx', script, planFile, '--out-dir', outDir, '--require-crops'], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  const parsed = JSON.parse(ok.stdout);
  assert.equal(parsed.passed, true);
  assert.equal(parsed.cropsExtracted, 1);
  const cropPng = PNG.sync.read(await readFile(parsed.crops[0].output));
  assert.deepEqual([cropPng.width, cropPng.height], [80, 64]);

  // Flip facingCamera to palm without flipping thumbSide => CLI returns exit code 2.
  await writeFile(planFile, JSON.stringify([{
    shotId: '38', character: '普莉希拉', side: 'right',
    extensionDir: 'right', facingCamera: 'palm', thumbSide: 'up', pose: 'grip', reviewed: true,
  }]));
  const fail = spawnSync(process.execPath, ['--import', 'tsx', script, planFile], { encoding: 'utf8' });
  assert.equal(fail.status, 2);
});
