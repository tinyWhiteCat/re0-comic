import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

type Shot = { id: string; start: number; end: number };
const rate = 16000, radius = rate / 10;
const minVariance = 1e-10, minCorrelation = 0.99;

function decode(file: string) {
  const bytes = execFileSync('ffmpeg', [
    '-nostdin', '-v', 'error', '-xerror', '-copyts', '-i', path.resolve(file), '-map', '0:a:0',
    '-af', 'aresample=16000:async=1:first_pts=0', '-ac', '1', '-f', 'f32le', 'pipe:1',
  ], { maxBuffer: 128 * 1024 * 1024 });
  return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
}

// Select by the reference signal only. All shifts must compare the same samples.
function measure(mix: Float32Array, encoded: Float32Array, shot: Shot) {
  const { id } = shot;
  const from = Math.round(shot.start * rate), to = Math.round(shot.end * rate);
  if (to > Math.min(mix.length, encoded.length)) return { id, status: 'out-of-range' };
  const left = Math.max(from, radius), right = Math.min(to, encoded.length - radius);
  const count = Math.min(rate / 2, right - left);
  if (count < rate / 10) return { id, status: 'short-window' };

  let start = left, energy = 0, mean = 0;
  for (let pos = left; ; pos = Math.min(pos + count, right - count)) {
    let sum = 0, square = 0;
    for (let i = pos; i < pos + count; i++) {
      sum += mix[i];
      square += mix[i] * mix[i];
    }
    const power = square - sum * sum / count;
    if (!Number.isFinite(power)) return { id, status: 'invalid-signal' };
    if (power > energy) { start = pos; energy = power; mean = sum / count; }
    if (pos + count === right) break;
  }
  if (energy <= count * minVariance) return { id, status: 'quiet-reference' };
  const reference = Float64Array.from(mix.subarray(start, start + count), value => value - mean);
  const window = { id, start, count };
  let best = -Infinity, second = -Infinity, offset = 0;
  for (let shift = -radius; shift <= radius; shift++) {
    let dot = 0, sum = 0, square = 0;
    for (let i = 0; i < count; i++) {
      const value = encoded[start + shift + i];
      dot += reference[i] * value;
      sum += value;
      square += value * value;
    }
    const power = square - sum * sum / count;
    if (!Number.isFinite(power)) return { ...window, status: 'invalid-signal' };
    if (power <= count * minVariance) continue;
    const r = dot / Math.sqrt(energy * power);
    if (r > best) { second = best; best = r; offset = shift; }
    else if (r > second) second = r;
  }
  if (!Number.isFinite(best)) return { ...window, status: 'quiet-output' };
  const correlation = Math.min(1, best);
  if (best - second < 1e-6) return { ...window, correlation, status: 'ambiguous' };
  if (best < minCorrelation) return { ...window, correlation, status: 'weak-match' };
  return { ...window, correlation, offset, status: offset === 0 ? 'aligned' : 'shifted' };
}

export function checkAudioOffset(mix: Float32Array, encoded: Float32Array, shots: Shot[]) {
  if (!Array.isArray(shots) || !shots.length) throw Error('时间线须包含非空的 shots 数组。');
  const windows = shots.map((shot, index) => {
    if (typeof shot?.id !== 'string' || !shot.id.trim() || !Number.isFinite(shot.start) ||
        !Number.isFinite(shot.end) || shot.start < 0 || shot.end <= shot.start) {
      throw Error(`第 ${index + 1} 段须有镜号和有效的起止秒数。`);
    }
    return measure(mix, encoded, shot);
  });
  return { passed: windows.every(w => w.status === 'aligned'), rate, radius, minCorrelation, windows };
}

async function sha256(file: string) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mix, video, timeline, extra] = process.argv.slice(2);
  if (!timeline || extra) {
    console.log('Usage: check-audio-offset.ts 混音.wav 成片.mp4 时间线.json');
    if (mix !== '--help') process.exitCode = 1;
  } else {
    try {
      const { shots } = JSON.parse(readFileSync(timeline, 'utf8'));
      const report = checkAudioOffset(decode(mix), decode(video), shots);
      const inputs = await Promise.all([mix, video, timeline].map(async file => ({ file, sha256: await sha256(file) })));
      console.log(JSON.stringify({ inputs, ...report }, null, 2));
      if (!report.passed) process.exitCode = 2;
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    }
  }
}
