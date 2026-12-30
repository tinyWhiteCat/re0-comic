import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dbfs = (amplitude: number) => amplitude === 0 ? null : Number((20 * Math.log10(amplitude)).toFixed(4));

function decoder(file: string, start?: number, end?: number) {
  const input = ['-protocol_whitelist', 'file', '-i', path.resolve(file)];
  const probe = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries',
    'stream=sample_rate,channels,time_base,start_pts,duration_ts', '-of', 'json', ...input], { encoding: 'utf8' });
  const stream = JSON.parse(probe).streams?.[0];
  if (!stream) throw Error(`${file} 没有音轨。`);
  const rate = Number(stream.sample_rate), count = Number(stream.channels);
  const [num, den] = stream.time_base.split('/').map(Number);
  // WAV often has no start_pts. Use the declared duration to exclude AAC tail padding.
  const first = stream.start_pts ?? 0, last = first + stream.duration_ts;
  if (!Number.isInteger(rate) || rate <= 0 || !Number.isInteger(count) || count <= 0 ||
      !Number.isFinite(last * num / den) || last <= first) throw Error(`${file} 的音轨参数或时长无效。`);
  start ??= first * num / den;
  end ??= last * num / den;
  if (start < first * num / den || end > last * num / den) throw Error(`${file} 的测量窗口超出音轨范围。`);
  const from = Math.round(start * rate), to = Math.round(end * rate), samples = to - from;
  if (samples < 1) throw Error(`${file} 的窗口不足一个采样点。`);

  // Trim by timestamps, without padding gaps, changing speed or mixing channels.
  const args = ['-nostdin', '-v', 'error', '-xerror', '-copyts', ...input, '-map', '0:a:0',
    '-af', `asettb=1/sr,atrim=start_pts=${from}:end_pts=${to}`, '-f', 'f32le', 'pipe:1'];
  return { args, rate, count, from, to, samples, expected: samples * count * 4 };
}

function measureTrack(file: string, start: number, end: number) {
  const { args, rate, count, from, to, samples, expected } = decoder(file, start, end);
  const pcm = execFileSync('ffmpeg', args, { maxBuffer: expected + 65536 });
  if (pcm.length !== expected) throw Error(`${file} 的实测样本数与窗口不符，请核对时间戳和文件完整性。`);
  const channels = Array.from({ length: count }, (_, i) => {
    let square = 0, peak = 0;
    for (let pos = i * 4; pos < pcm.length; pos += count * 4) {
      const x = pcm.readFloatLE(pos);
      if (!Number.isFinite(x)) throw Error(`${file} 含无效的采样值。`);
      square += x * x;
      peak = Math.max(peak, Math.abs(x));
    }
    return { channel: i + 1, samples, silent: peak === 0, rmsDbfs: dbfs(Math.sqrt(square / samples)), peakDbfs: dbfs(peak) };
  });
  return { file, sampleRate: rate, startSample: from, endSample: to, channels };
}

export function measureAudioWindow(start: number, end: number, files: string[]) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
    throw Error('起止秒数须为非负有限数，止秒须晚于起秒。');
  }
  if (!files.length || files.some(f => !f.trim())) throw Error('请提供至少一个本地音视频文件。');
  return { start, end, tracks: files.map(file => measureTrack(file, start, end)) };
}

async function scanTrack(file: string, thresholdDbfs: number) {
  const { args, rate, count, from, to, expected } = decoder(file);
  const quietRanges: { start: number; end: number; windows: number; silentWindows: number }[] = [];
  let windows = 0, quietWindows = 0, silentWindows = 0, energy = 0, values = 0;
  function closeWindow() {
    const startSample = from + windows * rate;
    // Sum channel energies before taking the log. Opposite polarities must not cancel.
    if (10 * Math.log10(energy / values) < thresholdDbfs) {
      const start = startSample / rate;
      const prev = quietRanges.at(-1);
      if (prev?.end !== start) quietRanges.push({ start, end: start, windows: 0, silentWindows: 0 });
      const range = quietRanges.at(-1)!;
      range.end = (startSample + values / count) / rate;
      range.windows++;
      quietWindows++;
      if (energy === 0) { range.silentWindows++; silentWindows++; }
    }
    windows++;
    energy = values = 0;
  }

  const child = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let diagnostic = '', bytes = 0, tail = Buffer.alloc(0);
  child.stderr.setEncoding('utf8').on('data', chunk => { diagnostic = (diagnostic + chunk).slice(-2048); });
  const closed = once(child, 'close').catch(error => { diagnostic = error.message; return [-1]; });
  try {
    for await (const chunk of child.stdout) {
      bytes += chunk.length;
      const pcm = tail.length ? Buffer.concat([tail, chunk]) : chunk;
      const end = pcm.length - pcm.length % 4;
      for (let i = 0; i < end; i += 4) {
        const value = pcm.readFloatLE(i);
        if (!Number.isFinite(value)) throw Error(`${file} 含无效的采样值。`);
        energy += value * value;
        if (++values === rate * count) closeWindow();
      }
      tail = pcm.subarray(end);
    }
    if ((await closed)[0] !== 0) throw Error(`${file} 解码失败。 ${diagnostic.trim()}`);
  } finally {
    if (child.exitCode === null) child.kill();
  }
  if (bytes !== expected) throw Error(`${file} 的实测样本数与窗口不符，请核对时间戳和文件完整性。`);
  if (values) closeWindow();
  return { file, sampleRate: rate, channels: count, startSample: from, endSample: to,
    windows, quietWindows, silentWindows, quietRanges };
}

export async function scanQuietWindows(thresholdDbfs: number, files: string[]) {
  if (!Number.isFinite(thresholdDbfs) || thresholdDbfs > 0) throw Error('低电平阈值须为不大于 0 的有限数，单位 dBFS。');
  if (!files.length || files.some(f => !f.trim())) throw Error('请提供至少一个本地音视频文件。');
  const tracks = [];
  for (const file of files) tracks.push(await scanTrack(file, thresholdDbfs));
  return { thresholdDbfs, tracks, scope: '低电平区间仅供复听，不能据此判断混音中能否听见配乐。' };
}

const usage = `npx tsx .agents/skills/re0-arc7-comic-video/scripts/measure-audio-window.ts 起秒 止秒 音轨1 [音轨2 ...]
按共同时间轴测各文件首条音轨，起点计入、终点不计入，边界就近取样。各声道分别报告样本数、RMS 和采样峰值（dBFS）。
全零时 silent 为 true，两项电平为 null。空窗或越界退出 1。

npx tsx .agents/skills/re0-arc7-comic-video/scripts/measure-audio-window.ts --quiet-below -43 配乐.wav [另一版配乐.wav ...]
从各轨起点按秒合并声道能量，末窗按实长。quietWindows 为 RMS 严格低于阈值的窗口数，含全零的 silentWindows。
quietRanges 按时间合并相邻低电平窗，起止单位为秒。阈值按需指定，只用于定位复听范围。`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [start, end, ...files] = process.argv.slice(2);
  if (start === '--help') console.log(usage);
  else {
    try {
      if (!start?.trim() || !end?.trim() || !files.length) throw Error(usage);
      const report = start === '--quiet-below'
        ? await scanQuietWindows(Number(end), files)
        : measureAudioWindow(Number(start), Number(end), files);
      console.log(JSON.stringify(report, null, 2));
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    }
  }
}
