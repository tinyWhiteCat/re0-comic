import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { measureAudioWindow } from './measure-audio-window.js';

const cli = fileURLToPath(new URL('./measure-audio-window.ts', import.meta.url));
const run = (...args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', cli, ...args], { encoding: 'utf8' });
function tempDir(t: TestContext) {
  const dir = mkdtempSync(path.join(tmpdir(), 're0-window-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('CLI measures the same half-open window at native rates and separates silence, RMS and sample peak', t => {
  const dir = tempDir(t), wav = path.join(dir, '双声道.wav'), mono = path.join(dir, '单声道.wav');
  const stereo = Buffer.alloc(4000 * 4);
  for (let n = 0; n < 4000; n++) {
    const inside = n >= 1000 && n < 3000;
    stereo.writeInt16LE(inside ? (n % 2 ? 0 : -16384) : -32768, n * 4);
    stereo.writeInt16LE(inside ? 0 : -32768, n * 4 + 2);
  }
  execFileSync('ffmpeg', ['-v', 'error', '-f', 's16le', '-ar', '8000', '-ac', '2', '-i', 'pipe:0', wav], { input: stereo });
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'aevalsrc=0.25:s=16000:d=0.5', mono]);
  const result = run('0.125', '0.375', wav, mono);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  const [a, b] = report.tracks;
  assert.equal(a.sampleRate, 8000);
  assert.deepEqual(a.channels, [
    { channel: 1, samples: 2000, silent: false, rmsDbfs: -9.0309, peakDbfs: -6.0206 },
    { channel: 2, samples: 2000, silent: true, rmsDbfs: null, peakDbfs: null },
  ]);
  assert.equal(b.sampleRate, 16000);
  assert.deepEqual(b.channels, [{ channel: 1, samples: 4000, silent: false, rmsDbfs: -12.0412, peakDbfs: -12.0412 }]);
  assert.ok(!('passed' in report));
  assert.throws(() => measureAudioWindow(0, 0.00001, [wav]), /不足一个采样点/);
  assert.throws(() => measureAudioWindow(0.375, 0.6, [wav]), /超出音轨范围/);
});

test('first AAC track uses the MP4 timeline and missing coverage is never reported as silence', t => {
  const dir = tempDir(t), clip = path.join(dir, '成片.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=32x32:d=1',
    '-itsoffset', '0.15', '-f', 'lavfi', '-i', 'sine=frequency=400:r=48000:d=0.5',
    '-f', 'lavfi', '-i', 'anullsrc=r=48000:d=1', '-map', '0:v', '-map', '1:a', '-map', '2:a',
    '-c:v', 'libx264', '-c:a', 'aac', clip]);
  const [a] = measureAudioWindow(0.2, 0.3, [clip]).tracks;
  assert.equal(a.channels.length, 1);
  assert.equal(a.channels[0].samples, 4800);
  assert.equal(a.channels[0].silent, false);
  assert.throws(() => measureAudioWindow(0.1, 0.2, [clip]), /超出音轨范围/);
  const tail = run('0.6', '0.7', clip);
  assert.equal(tail.status, 1);
  assert.equal(tail.stdout, '');
  assert.match(tail.stderr, /超出音轨范围/);
});

test('empty and invalid ranges fail before decoding', () => {
  for (const [from, to] of [[-1, 1], [0, 0], [2, 1], [0, Infinity], [NaN, 1]]) {
    assert.throws(() => measureAudioWindow(from, to, ['example.wav']), /起止秒数/);
  }
  assert.throws(() => measureAudioWindow(0, 1, []), /至少一个/);
});
