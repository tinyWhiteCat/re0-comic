import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { promisify } from 'node:util';
import { PNG } from 'pngjs';
import { subpixelCameraFilter } from '../../../../scripts/lib/subpixel-camera.js';
import { assertPreviewDuration, renderMotionPreview } from './render-motion-preview.js';

const run = promisify(execFile);
const width = 160;
const height = 90;
const configuration = {
  width, height, fps: 24, frames: 9,
  camera: {
    startZoom: 1.25, endZoom: 1.25,
    startCenter: [0, 0], endCenter: [1, 1],
    motionWindow: [0.25, 0.75], easing: 'smoothstep',
  },
};
const gray = (x: number, y: number) => 32 + Math.floor(x / 2) + Math.floor(y * 0.8);

async function fixture(context: TestContext) {
  const directory = await mkdtemp(path.join(tmpdir(), 're0-motion-preview-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const image = path.join(directory, 'source still.png');
  const camera = path.join(directory, 'camera plan.json');
  const output = path.join(directory, 'motion preview.mp4');
  return { image, camera, output };
}

test('checks a 180-frame plan against the measured video track duration', () => {
  const plan = { frames: 180, fps: 24 };
  assertPreviewDuration({ time_base: '1/12288', duration_ts: 92160 }, plan);
  assert.throws(() => assertPreviewDuration({ time_base: '1/12800', duration_ts: 95232 }, plan), /7\.44 秒.*7\.5 秒/);
  assert.throws(() => assertPreviewDuration({ time_base: '1/12288', duration_ts: 92160 + 512 }, plan), /视频轨时长/);
});

test('allows only rounding to the nearest video tick and requires a measured duration', () => {
  const plan = { frames: 1, fps: 24 };
  assertPreviewDuration({ time_base: '1/1000', duration_ts: 42 }, plan);
  assert.throws(() => assertPreviewDuration({ time_base: '1/1000', duration_ts: 41 }, plan), /视频轨时长/);
  assert.throws(() => assertPreviewDuration({ time_base: '1/1000' }, plan), /时长无效/);
  assert.throws(() => assertPreviewDuration({ time_base: '1/0', duration_ts: 42 }, plan), /时间基/);
});

test('moves a visible landmark and retains sampled details at all clamped source edges', async context => {
  const { image, camera, output } = await fixture(context);
  const still = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = x >= 76 && x <= 83 ? 250 : gray(x, y);
      still.data.set([value, value, value, 255], (y * width + x) * 4);
    }
  }
  await Promise.all([
    writeFile(image, PNG.sync.write(still)), writeFile(camera, JSON.stringify(configuration)),
  ]);

  assert.deepEqual(await renderMotionPreview(image, camera, output), {
    file: output, width, height, fps: 24, frames: 9,
    inputSize: [160, 90], tightestInputCrop: [128, 72], inputScaleX: 1.25,
  });
  const { stdout: pixels } = await run('ffmpeg', [
    '-v', 'error', '-xerror', '-nostdin', '-i', output, '-vf', 'format=gray',
    '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1',
  ], { encoding: 'buffer' });
  assert.equal(pixels.length, width * height * 9);
  const sample = (frame: number, x: number, y: number) => pixels[(frame * height + y) * width + x];
  const marker = (frame: number) => {
    const lit = Array.from({ length: width }, (_, x) => x).filter(x => sample(frame, x, 45) > 220);
    assert.ok(lit.length >= 8 && lit.length <= 12, `frame ${frame} landmark width ${lit.length}`);
    return (lit[0] + lit.at(-1)!) / 2;
  };
  const measurements = [
    { frame: 0, x: 0, y: 0 }, { frame: 2, x: 0, y: 0 }, { frame: 4, x: 16, y: 9 },
    { frame: 6, x: 32, y: 18 }, { frame: 8, x: 32, y: 18 },
  ];
  for (const { frame, x, y } of measurements) {
    const expectedMarker = (79.5 - x) * 1.25;
    const actualMarker = marker(frame);
    assert.ok(Math.abs(actualMarker - expectedMarker) <= 2, `frame ${frame} landmark: ${actualMarker} ≈ ${expectedMarker}`);
    for (const [outputX, outputY] of [[2, 2], [157, 2], [2, 87], [157, 87]]) {
      const expected = gray(x + outputX / 1.25, y + outputY / 1.25);
      const actual = sample(frame, outputX, outputY);
      assert.ok(Math.abs(actual - expected) <= 5, `frame ${frame} corner ${outputX},${outputY}: ${actual} ≈ ${expected}`);
    }
  }
  assert.deepEqual(await readFile(image), PNG.sync.write(still));
});

test('rejects an occupied output and keeps its existing bytes', async context => {
  const { image, camera, output } = await fixture(context);
  await writeFile(output, 'existing result');
  await assert.rejects(renderMotionPreview(image, camera, output), /输出已存在/);
  assert.equal(await readFile(output, 'utf8'), 'existing result');
});

test('reports the input crop after aspect fill and uses only startZoom on a single frame', async context => {
  const { image, camera, output } = await fixture(context);
  const input = new PNG({ width: 240, height: 180 });
  await writeFile(image, PNG.sync.write(input));
  await writeFile(camera, JSON.stringify({
    ...configuration, frames: 1, camera: { ...configuration.camera, startZoom: 1.5, endZoom: 3 },
  }));
  const preview = await renderMotionPreview(image, camera, output);
  assert.deepEqual(preview.inputSize, [240, 180]);
  // The intermediate image is center-cropped to an even 240×134 before zoom.
  assert.deepEqual(preview.tightestInputCrop, [160, 89]);
  assert.equal(preview.inputScaleX, 1);
});

test('preserves 2x super-resolution detail during zoom-in without pre-downscaling to output size', async context => {
  const { image, camera, output } = await fixture(context);
  const srcW = 320, srcH = 180;
  const hiRes = new PNG({ width: srcW, height: srcH });
  // Draw alternating 2px vertical bars in the center region that would alias/blur if pre-downscaled to 160x90 first.
  for (let y = 0; y < srcH; y++) {
    for (let x = 0; x < srcW; x++) {
      const band = Math.floor(x / 2) % 2 === 0 ? 235 : 25;
      hiRes.data.set([band, band, band, 255], (y * srcW + x) * 4);
    }
  }
  const zoom2xPlan = {
    width: 160, height: 90, fps: 24, frames: 3,
    camera: {
      startZoom: 2, endZoom: 2,
      startCenter: [0.5, 0.5], endCenter: [0.5, 0.5],
      motionWindow: [0, 1], easing: 'smoothstep',
    },
  };
  await Promise.all([
    writeFile(image, PNG.sync.write(hiRes)),
    writeFile(camera, JSON.stringify(zoom2xPlan)),
  ]);
  await renderMotionPreview(image, camera, output);
  const { stdout: pixels } = await run('ffmpeg', [
    '-v', 'error', '-xerror', '-nostdin', '-i', output, '-vf', 'format=gray',
    '-frames:v', '1', '-f', 'rawvideo', 'pipe:1',
  ], { encoding: 'buffer' });
  let minLuma = 255, maxLuma = 0;
  for (let x = 20; x < 140; x++) {
    const v = pixels[45 * 160 + x]!;
    if (v < minLuma) minLuma = v;
    if (v > maxLuma) maxLuma = v;
  }
  // At 2x zoom into a 2x source, 2px source bars remain sharp 2px output bars with high contrast.
  assert.ok(maxLuma - minLuma > 120, `expected high-frequency contrast > 120, got ${maxLuma - minLuma}`);
});

test('an encoded slow horizontal move advances a landmark between whole pixels', async context => {
  const { image, camera, output } = await fixture(context);
  const frames = 49;
  const zoom = 1.25;
  const startX = 0.48;
  const endX = 0.51;
  const still = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = x >= 76 && x <= 83 ? 246 : 29;
      still.data.set([value, value, value, 255], (y * width + x) * 4);
    }
  }
  const plan = {
    ...configuration, frames,
    camera: {
      ...configuration.camera,
      startZoom: zoom, endZoom: zoom, startCenter: [startX, 0.5], endCenter: [endX, 0.5], motionWindow: [0, 1],
    },
  };
  await Promise.all([writeFile(image, PNG.sync.write(still)), writeFile(camera, JSON.stringify(plan))]);
  await renderMotionPreview(image, camera, output);
  const { stdout: pixels } = await run('ffmpeg', [
    '-v', 'error', '-xerror', '-nostdin', '-i', output, '-vf', 'format=gray',
    '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1',
  ], { encoding: 'buffer' });
  assert.equal(pixels.length, frames * width * height);
  const positions = Array.from({ length: frames }, (_, frame) => {
    const row = (frame * height + Math.floor(height / 2)) * width;
    let mass = 0;
    let moment = 0;
    for (let x = 60; x < 100; x++) {
      const luma = Math.max(0, pixels[row + x] - 50);
      mass += luma;
      moment += x * luma;
    }
    assert.ok(mass > 1_000, `frame ${frame} contains the bright landmark`);
    return moment / mass;
  });
  const travel = (endX - startX) * width * zoom;
  const expected = positions.map((_, frame) => {
    const t = frame / (frames - 1);
    return -travel * t * t * (3 - 2 * t);
  });
  const stepErrors = positions.slice(1).map((at, index) =>
    (at - positions[index]) - (expected[index + 1] - expected[index]));
  const rms = Math.sqrt(stepErrors.reduce((sum, error) => sum + error * error, 0) / stepErrors.length);
  assert.ok(rms < 0.10, `subpixel step error should stay below 0.10 px, got ${rms}`);
  assert.ok(Math.abs(positions.at(-1)! - positions[0] + travel) < 0.3, 'total camera travel is preserved');
});

test('split renders sample the same frames as one continuous camera move', async context => {
  const { image } = await fixture(context);
  const still = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = gray(x, y);
      still.data.set([value, value, value, 255], (y * width + x) * 4);
    }
  }
  await writeFile(image, PNG.sync.write(still));
  const camera = {
    startZoom: 1.02, endZoom: 1.2,
    startCenter: [0.5, 0.5], endCenter: [0.55, 0.48], motionWindow: [0.2, 0.86],
  } as const;
  const total = 25;
  const split = 13;
  const render = async (count: number, offset: number) => {
    const filters = [
      'format=yuv444p', `loop=loop=${count - 1}:size=1:start=0`,
      subpixelCameraFilter(camera, total, offset), 'format=gray',
    ];
    const { stdout } = await run('ffmpeg', [
      '-v', 'error', '-xerror', '-nostdin', '-framerate', '24', '-i', image,
      '-vf', filters.join(','), '-frames:v', String(count), '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1',
    ], { encoding: 'buffer' });
    assert.equal(stdout.length, width * height * count);
    return stdout;
  };
  const [whole, before, after] = await Promise.all([render(total, 0), render(split, 0), render(total - split, split)]);
  assert.ok(whole.equals(Buffer.concat([before, after])), 'split camera must continue at the correct offset');
});
