import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { checkContact } from './check-contact.js';

const transforms = [[1, 0, 0], [1.25, 3, 1], [1.25, 4, 2]];
const config = { startFrame: 1, transforms, regions: { foot: [9, 9, 23, 27], floor: [34, 10, 48, 30] } };
const gray = (x: number, y: number) => y < 6 ? 42 : (x * 47 + y * 89 + x * y) & 255;

async function fixture(t: TestContext) {
  const dir = await mkdtemp(path.join(tmpdir(), 're0-contact-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'camera move.mp4'), image = path.join(dir, 'still.png');
  const still = new PNG({ width: 56, height: 40 });
  for (let y = 0; y < still.height; y++) for (let x = 0; x < still.width; x++) {
    const value = gray(x, y);
    still.data.set([value, value, value, 255], (y * still.width + x) * 4);
  }
  await writeFile(image, PNG.sync.write(still));
  const width = 96, height = 64, frameBytes = width * height * 3 / 2;
  // The foot changes brightness without moving on the middle frame, then slips on the last.
  const data = Buffer.alloc(frameBytes * 4, 128);
  transforms.forEach(([scale, tx, ty], i) => {
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const slips = i === 2 && x < 39;
      const sx = Math.floor((x + 0.5 - tx - (slips ? 2 : 0)) / scale);
      const sy = Math.floor((y + 0.5 - ty + (slips ? 1 : 0)) / scale);
      const light = i === 1 && x < 39 ? 12 : 0;
      data[(i + 1) * frameBytes + y * width + x] = Math.round(16 + gray(sx, sy) * 219 / 255) + light;
    }
  });
  execFileSync('ffmpeg', [
    '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', '96x64', '-colorspace', 'bt709', '-color_range', 'tv', '-i', 'pipe:0',
    '-c:v', 'libx264', '-qp', '0', '-colorspace', 'bt709', '-color_range', 'tv', video,
  ], { input: data });
  return { dir, video, image };
}

test('camera correction keeps the floor still and isolates local slip on the final frame', async t => {
  const { dir, video, image } = await fixture(t);
  const file = path.join(dir, 'plan.json');
  await writeFile(file, JSON.stringify(config));
  const script = fileURLToPath(new URL('./check-contact.ts', import.meta.url));
  const result = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', script, video, image, file], { encoding: 'utf8' }));
  assert.deepEqual(result.all.map(({ frame, foot }: { frame: number; foot: { dx: number; dy: number } }) =>
    [frame, foot.dx, foot.dy]), [[1, 0, 0], [2, 0, 0], [3, 2, -1]]);
  assert.equal(result.stats.floor.maxOffsetPx, 0);
  assert.ok(result.all[0].foot.mae <= 0.5);
  assert.ok(Math.abs(result.all[1].foot.mae - 12) <= 0.5);
  assert.ok(result.stats.floor.maxLumaError <= 0.5, JSON.stringify(result));
  assert.equal(result.stats.foot.maxOffsetPx, Math.hypot(2, 1));
  assert.ok(result.stats.foot.maxLumaError > 10);
});

test('rejects invalid sample regions and missing frames rather than indicating stable contact', async t => {
  const { video, image } = await fixture(t);
  const measure = (rect: number[]) => checkContact(video, image, { ...config, regions: { test: rect } });
  await assert.rejects(measure([8, 3, 24, 6]), /纹理/);
  await assert.rejects(measure([1, 8, 27, 22]), /超出视频/);
  await assert.rejects(measure([8, 8, 70, 22]), /原图范围/);
  await assert.rejects(checkContact(video, image, { ...config, startFrame: 2 }), /帧不全/);
  await assert.rejects(checkContact(video, image, { ...config, transforms: [[0, 1, 2]] }));
  await assert.rejects(checkContact(video, image, { ...config, regions: {} }), /须指定/);
});
