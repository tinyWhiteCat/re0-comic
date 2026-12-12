import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkAudioOffset } from './check-audio-offset.js';

const shots = [{ id: '01', start: 0, end: 0.25 }, { id: '02', start: 0.25, end: 0.5 }];
let seed = 52;
const mix = Float32Array.from({ length: 8000 }, () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32 - 0.5;
});

test('first and last shots leave room for every offset and normalize gain and DC', () => {
  for (const shift of [-1600, -37, 0, 19, 1600]) {
    const encoded = mix.map((_, i) => (mix[i - shift] ?? 0) * 0.45 + 0.2);
    const report = checkAudioOffset(mix, encoded, shots);
    assert.equal(report.passed, shift === 0);
    assert.equal(report.windows.length, 2);
    for (const window of report.windows) {
      assert.ok('offset' in window);
      assert.equal(window.offset, shift);
      assert.ok(window.start >= report.radius);
      assert.ok(window.start + window.count + report.radius <= encoded.length);
      assert.ok(window.correlation > 0.99999);
    }
  }
});

test('a missing or inconclusive measurement never counts as zero offset', () => {
  const silence = new Float32Array(mix.length);
  const repeating = mix.map((_, i) => i % 2 ? 0.1 : -0.1);
  const check = (a: Float32Array, b: Float32Array, end = 0.5) => {
    const result = checkAudioOffset(a, b, [{ id: '01', start: 0, end }]);
    assert.equal(result.passed, false);
    assert.ok(!('offset' in result.windows[0]));
    return result.windows[0].status;
  };
  assert.equal(check(silence.fill(0.25), mix), 'quiet-reference');
  assert.equal(check(mix, silence.fill(0)), 'quiet-output');
  assert.equal(check(mix, mix.map(() => NaN)), 'invalid-signal');
  assert.equal(check(repeating, repeating), 'ambiguous');
  assert.equal(check(mix, mix.slice().reverse()), 'weak-match');
  assert.equal(check(mix, mix, 0.15), 'short-window');
  assert.equal(check(mix, mix.slice(0, 7999)), 'out-of-range');
  assert.throws(() => checkAudioOffset(mix, mix, []), /shots/);
  assert.throws(() => checkAudioOffset(mix, mix, [{ ...shots[0], start: -0.1 }]), /起止/);
});

test('CLI checks real AAC against a WAV and retains delayed container timestamps', async context => {
  const dir = await mkdtemp(path.join(tmpdir(), 're0-audio-offset-'));
  context.after(() => rm(dir, { recursive: true, force: true }));
  const wav = path.join(dir, '混音.wav'), mp4 = path.join(dir, '成片.mp4');
  const timeline = path.join(dir, 'timeline.json');
  const cli = fileURLToPath(new URL('./check-audio-offset.ts', import.meta.url));
  await writeFile(timeline, JSON.stringify({ shots }));
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
    'anoisesrc=sample_rate=48000:duration=1:seed=52', '-af', 'lowpass=f=800,lowpass=f=800', wav]);
  for (const delay of [0, 0.05]) {
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=s=32x32:d=1',
      '-itsoffset', String(delay), '-i', wav, '-c:v', 'libx264', '-c:a', 'aac', '-b:a', '192k', mp4]);
    const result = spawnSync(process.execPath, ['--import', 'tsx', cli, wav, mp4, timeline], { encoding: 'utf8' });
    assert.equal(result.status, delay ? 2 : 0, result.stderr + result.stdout);
    const report = JSON.parse(result.stdout);
    assert.equal(report.passed, !delay);
    assert.match(report.inputs[1].sha256, /^[a-f0-9]{64}$/);
    for (const window of report.windows) assert.ok(Math.abs(window.offset - delay * report.rate) < 16, result.stdout);
  }
});
