import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { promisify } from 'node:util';
import { PNG } from 'pngjs';
import { renderMotionPreview } from './render-motion-preview.js';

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
