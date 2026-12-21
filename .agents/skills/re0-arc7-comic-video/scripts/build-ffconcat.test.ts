import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { buildFfconcat } from './build-ffconcat.js';
import { checkConstantRate } from './extract-review-frames.js';

const exec = promisify(execFile);
const cli = fileURLToPath(new URL('./build-ffconcat.ts', import.meta.url));

test('every ffconcat cut rounds once, including the final boundary at different frame rates', () => {
  const parts = [1, 1, 1, 19, 86, 4, 533].map((frames, i) => ({ file: i + '.mp4', frames }));
  for (const fps of [24, 25, 60, 30000 / 1001]) {
    const { ffconcat, totalFrames } = buildFfconcat({ fps, parts });
    const durations = [...ffconcat.matchAll(/^duration (\d+)\.(\d{6})$/gm)].map(m => Number(m[1] + m[2]));
    assert.equal(durations.length, parts.length);
    let frames = 0, us = 0;
    for (const [i, part] of parts.entries()) {
      frames += part.frames;
      us += durations[i];
      assert.equal(us, Math.round(frames * 1e6 / fps));
    }
    assert.equal(totalFrames, frames);
  }
});

test('invalid timing, URLs and embedded ffconcat directives are rejected', () => {
  const part = { file: 'source.mp4', frames: 2 };
  for (const fps of [0, -1, NaN, Infinity, 1e-25]) {
    assert.throws(() => buildFfconcat({ fps, parts: [part] }));
  }
  assert.throws(() => buildFfconcat({ fps: 24, parts: [] }));
  for (const frames of [0, -4, 2.5, 1e18, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => buildFfconcat({ fps: 24, parts: [{ ...part, frames }] }));
  }
  for (const file of ['', '  ', 'a\0b', "a'\nfile 'b", 'x\ry', '//host/a', 'http://host/a', 'file:a', 'pipe:0']) {
    assert.throws(() => buildFfconcat({ fps: 24, parts: [{ ...part, file }] }));
  }
});

test('a one-tick error is detectable with integral ticks per frame, including 24000/1001 fps', () => {
  const packets = [-2, -1, 0, 1].map(dts => ({ dts }));
  const expected = { fps: 24000 / 1001, totalFrames: 4 };
  checkConstantRate(expected, packets, [9, 1010, 2011, 3012], [1n, 24000n]);
  assert.throws(() => checkConstantRate(expected, packets, [9, 1010, 2012, 3012], [1n, 24000n]), /第 2 帧的 PTS/);
  checkConstantRate({ fps: 24, totalFrames: 4 }, packets, [7, 48, 90, 132], [1n, 1000n]);
});

test('real concat copy stays on the frame grid where per-segment rounding loses a tick', async t => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'ffconcat-clock-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const file = "镜头 'A'.mp4";
  const parts = Array.from({ length: 70 }, () => ({ file, frames: 2 }));
  await writeFile(path.join(cwd, 'parts.json'), JSON.stringify({ fps: 24, parts }));
  const run = (...args: string[]) => exec(process.execPath, ['--import', 'tsx', cli, path.join(cwd, 'parts.json'), ...args]);
  const ffmpeg = (...args: string[]) => exec('ffmpeg', ['-nostdin', '-v', 'error', ...args], { cwd });
  await ffmpeg('-f', 'lavfi', '-i', 'color=size=32x32:rate=24', '-frames:v', '2', '-c:v', 'libx264',
    '-threads', '1', '-bf', '0', '-video_track_timescale', '24000', file);
  const { stdout } = await run();
  for (const [name, text] of [['good', stdout], ['bad', stdout.replaceAll('0.083334', '0.083333')]]) {
    await writeFile(path.join(cwd, name + '.txt'), text);
    await ffmpeg('-f', 'concat', '-safe', '0', '-i', name + '.txt', '-c', 'copy',
      '-video_track_timescale', '24000', name + '.mp4');
  }
  const report = await run('--check', path.join(cwd, 'good.mp4'));
  assert.deepEqual(JSON.parse(report.stdout), { fps: 24, totalFrames: 140, timeBase: '1/24000', passed: true });
  await assert.rejects(run('--check', path.join(cwd, 'bad.mp4')), /第 126 帧的 PTS/);
});
