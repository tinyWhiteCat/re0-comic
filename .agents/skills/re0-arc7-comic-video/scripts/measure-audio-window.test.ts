import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { measureAudioWindow, scanQuietWindows } from './measure-audio-window.js';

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

test('quiet scan uses mean channel energy and merges consecutive windows, keeping the true tail length', t => {
  const dir = tempDir(t), stereo = path.join(dir, '配乐.wav'), mono = path.join(dir, '另一版.wav');
  const pcm = Buffer.alloc(34000 * 4); // 4.25 s at 8 kHz
  for (let n = 0; n < 34000; n++) {
    const second = Math.floor(n / 8000);
    if (second !== 2) pcm.writeInt16LE(8192, n * 4);
    if (second === 0 || second === 3) pcm.writeInt16LE(-8192, n * 4 + 2);
  }
  execFileSync('ffmpeg', ['-v', 'error', '-f', 's16le', '-ar', '8000', '-ac', '2', '-i', 'pipe:0', stereo], { input: pcm });
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'aevalsrc=0.25:s=16000:d=0.25', mono]);
  const result = run('--quiet-below', '-14', stereo, mono);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.thresholdDbfs, -14);
  assert.ok(!('passed' in report));
  assert.deepEqual(report.tracks, [
    { file: stereo, sampleRate: 8000, channels: 2, startSample: 0, endSample: 34000,
      windows: 5, quietWindows: 3, silentWindows: 1, quietRanges: [
        { start: 1, end: 3, windows: 2, silentWindows: 1 },
        { start: 4, end: 4.25, windows: 1, silentWindows: 0 },
      ] },
    { file: mono, sampleRate: 16000, channels: 1, startSample: 0, endSample: 4000,
      windows: 1, quietWindows: 0, silentWindows: 0, quietRanges: [] },
  ]);
});

test('quiet scan uses a strict threshold and rejects invalid input before decoding', async t => {
  for (const threshold of [1, NaN, Infinity, -Infinity]) {
    await assert.rejects(scanQuietWindows(threshold, ['absent.wav']), /阈值/);
  }
  await assert.rejects(scanQuietWindows(-43, []), /至少一个/);
  const file = path.join(tempDir(t), '满幅.wav');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'aevalsrc=-1:s=8000:d=1', file]);
  const { tracks: [track] } = await scanQuietWindows(0, [file]);
  assert.equal(track.windows, 1);
  assert.equal(track.quietWindows, 0);
});

test('optional band isolates a narrow tone per channel without changing the full-range measurements', t => {
  const dir = tempDir(t), wav = path.join(dir, '声层.wav');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
    'aevalsrc=0.25*sin(2*PI*9600*t)|0.5*sin(2*PI*440*t):s=48000:d=1', '-c:a', 'pcm_f32le', wav]);
  const result = run('--band', '9500', '9700', '0', '1', wav);
  assert.equal(result.status, 0, result.stderr);
  const [track] = JSON.parse(result.stdout).tracks;
  assert.deepEqual(track.channels, measureAudioWindow(0, 1, [wav]).tracks[0].channels);
  const { channelRmsDbfs: [left, right], binHz, firstBinHz, lastBinHz } = track.band;
  assert.equal(binHz, 48000 / 4096);
  assert.ok(firstBinHz >= 9500 && firstBinHz - binHz < 9500);
  assert.ok(lastBinHz <= 9700 && lastBinHz + binHz > 9700);
  assert.ok(Math.abs(left - 20 * Math.log10(0.25 / Math.SQRT2)) < 0.05);
  assert.ok(right < -80 && track.channels[1].rmsDbfs > -10);
  const bad = (lowHz: number, highHz: number, end = 1) => () => measureAudioWindow(0, end, [wav], { lowHz, highHz });
  assert.throws(bad(9500, 9700, 0.05), /4096/);
  assert.throws(bad(9700, 9500), /频带/);
  assert.throws(bad(9700, 24000), /采样率/);
  assert.throws(bad(50, 15000), /频点/);
  assert.throws(bad(100, 101), /频点/);
  assert.equal(run('--band', '9500', '9700', '--quiet-below', '-43', wav).status, 1);
});
