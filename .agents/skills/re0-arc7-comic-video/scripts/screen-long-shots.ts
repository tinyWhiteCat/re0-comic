import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const pixels = 96 * 40;
const maxBuffer = 64 * 1024 * 1024;
type Shot = { id: string; startFrame: number; endFrame: number };
type Timeline = { fps: number; frames?: number; shots: Shot[]; visualShots?: Shot[] };

function longShots({ fps, frames, shots }: Timeline) {
  if (!Number.isFinite(fps) || fps < 2 || !Array.isArray(shots) || !shots.length) {
    throw Error('时间线需有至少 2 fps 的恒定帧率和非空画面段（优先用 visualShots，未提供时用 shots）。');
  }
  if (frames !== undefined && (!Number.isSafeInteger(frames) || frames <= 0)) throw Error('总帧数无效。');
  let previousEnd = 0;
  const ids = new Set<string>();
  return shots.filter(({ id, startFrame, endFrame }) => {
    if (typeof id !== 'string' || !id.trim() || ids.has(id)) throw Error('镜号须为非空且不重复的字符串。');
    if (!Number.isSafeInteger(startFrame) || !Number.isSafeInteger(endFrame) || startFrame < previousEnd ||
        startFrame >= endFrame || (frames !== undefined && endFrame > frames)) {
      throw Error(`第 ${id} 镜帧范围无效、重叠或越界。`);
    }
    ids.add(id);
    previousEnd = endFrame;
    return endFrame - startFrame > 10 * fps;
  }).map(({ id, startFrame, endFrame }) => ({ id, startFrame, endFrame, seconds: (endFrame - startFrame) / fps }));
}

async function sample(input: string, timeline: Timeline, step: number) {
  const video = path.resolve(input);
  const probe = await exec('ffprobe', [
    '-v', 'error', '-select_streams', 'V:0', '-show_entries', 'stream=avg_frame_rate,r_frame_rate,nb_frames',
    '-of', 'json', video,
  ]);
  const stream = JSON.parse(probe.stdout).streams?.[0];
  if (!stream) throw Error('未找到视频流。');
  for (const rate of [stream.avg_frame_rate, stream.r_frame_rate]) {
    const [a, b] = rate.split('/').map(Number);
    if (!Number.isFinite(a / b) || Math.abs(a / b - timeline.fps) > 0.001) throw Error('视频帧率与时间线不符。');
  }
  const count = Number(stream.nb_frames);
  if (!Number.isSafeInteger(count) || count < timeline.shots.at(-1)!.endFrame ||
      (timeline.frames !== undefined && count !== timeline.frames)) throw Error('视频帧数未知或与时间线不符。');

  // Keep display frame numbers. Cropping before resizing excludes bottom subtitles.
  const { stdout } = await exec('ffmpeg', [
    '-nostdin', '-v', 'error', '-xerror', '-threads', '2', '-i', video, '-map', '0:V:0',
    '-filter_threads', '1', '-vf', `select='not(mod(n,${step}))',crop=iw:ih*0.75:0:0,scale=96:40:flags=area,format=gray`,
    '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1',
  ], { encoding: 'buffer', maxBuffer });
  if (stdout.length !== Math.ceil(count / step) * pixels) throw Error('实际抽帧数量与视频声明不符。');
  return stdout;
}

function measure(shot: Shot, data: Buffer, step: number, span: number) {
  const first = Math.ceil(shot.startFrame / step);
  const changes: number[] = [];
  for (let i = first + 1; i * step < shot.endFrame; i++) {
    let total = 0;
    for (let j = i * pixels; j < (i + 1) * pixels; j++) total += Math.abs(data[j] - data[j - pixels]);
    changes.push(total / pixels);
  }
  const mean = (values: number[]) => values.reduce((sum, d) => sum + d, 0) / values.length;
  let quietestChange = Infinity, start = first;
  for (let i = 0; i + span <= changes.length; i++) {
    const change = mean(changes.slice(i, i + span));
    if (change < quietestChange) { quietestChange = change; start = first + i; }
  }
  const reviewFrames = [0, Math.floor(span / 2), span].map(i => (start + i) * step);
  return { meanChange: mean(changes), quietestChange, reviewFrames };
}

export async function screenLongShots(timelineFile: string, video?: string) {
  const input: Timeline = JSON.parse(await readFile(timelineFile, 'utf8'));
  const timeline = { ...input, shots: input.visualShots === undefined ? input.shots : input.visualShots };
  const candidates = longShots(timeline);
  const { fps } = timeline;
  if (!video || !candidates.length) return { fps, shots: candidates, note: '仅按时长列出超过 10 秒的镜头。' };
  const step = Math.round(fps / 2), span = Math.round(3 * fps / step);
  const data = await sample(video, timeline, step);
  const shots = candidates.map(s => ({ ...s, ...measure(s, data, step, span) }))
    .sort((a, b) => a.quietestChange - b.quietestChange || a.meanChange - b.meanChange);
  const frames = shots.flatMap(s => s.reviewFrames.map(frame => ({ frame, purpose: `第 ${s.id} 镜低变化段复看` })));
  return {
    fps, sampleEveryFrames: step, windowSeconds: span * step / fps, shots, frames,
    note: '按最静片段的平均亮度差升序排列。低变化仅提示复看，需结合台词、局部动作和有意留白判断。',
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--help') || !args.length || args.length > 2) {
    console.log('用法  npx tsx .agents/skills/re0-arc7-comic-video/scripts/screen-long-shots.ts 时间线.json [恒定帧率视频.mp4]\n优先用 visualShots，未提供时用 shots。镜头起止帧为全局零起帧号，含 startFrame，不含 endFrame。视频模式输出可直接交给 extract-review-frames.ts。');
    if (!args.includes('--help')) process.exitCode = 1;
  } else {
    screenLongShots(args[0], args[1]).then(report => console.log(JSON.stringify(report, null, 2)))
      .catch(error => { console.error(error.message); process.exitCode = 1; });
  }
}
