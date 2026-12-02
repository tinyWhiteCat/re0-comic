import { execFile } from 'node:child_process';
import { link, lstat, mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { z } from 'zod';

const run = promisify(execFile);
const positiveInt = z.number().int().positive();
const evenSize = positiveInt.refine(value => value % 2 === 0, '画幅边长必须是正偶数。');
const normal = z.number().min(0).max(1);
const point = z.tuple([normal, normal]);
const previewSchema = z.object({
  width: evenSize,
  height: evenSize,
  fps: positiveInt,
  frames: positiveInt,
  camera: z.object({
    startZoom: z.number().min(1), endZoom: z.number().min(1),
    startCenter: point, endCenter: point,
    motionWindow: point.refine(([start, end]) => start < end, '运镜开始进度必须小于结束进度。'),
    easing: z.literal('smoothstep'),
  }),
});
type Preview = z.infer<typeof previewSchema>;

function cropFilter({ camera, frames }: Preview): string {
  const [start, end] = camera.motionWindow;
  // The perspective filter counts its first incoming frame as one.
  const progress = `clip(((in-1)/${Math.max(1, frames - 1)}-${start})/(${end}-${start}),0,1)`;
  const eased = `${progress}*${progress}*(3-2*${progress})`;
  const interpolate = (from: number, to: number) => `(${from}+(${to}-${from})*(${eased}))`;
  const zoom = interpolate(camera.startZoom, camera.endZoom);
  const x = interpolate(camera.startCenter[0], camera.endCenter[0]);
  const y = interpolate(camera.startCenter[1], camera.endCenter[1]);

  // The destination canvas samples this bounded rectangle in the source.
  const left = `clip(W*${x}-W/(2*${zoom}),0,W-W/${zoom})`;
  const top = `clip(H*${y}-H/(2*${zoom}),0,H-H/${zoom})`;
  const right = `${left}+W/${zoom}`;
  const bottom = `${top}+H/${zoom}`;
  return [
    `perspective=x0='${left}':y0='${top}'`, `x1='${right}':y1='${top}'`,
    `x2='${left}':y2='${bottom}'`, `x3='${right}':y3='${bottom}'`,
    'sense=source', 'interpolation=cubic', 'eval=frame',
  ].join(':');
}

export async function renderMotionPreview(imageFile: string, cameraFile: string, outputFile: string) {
  const output = path.resolve(outputFile);
  if (path.extname(output).toLowerCase() !== '.mp4') throw new Error('输出路径须使用 .mp4 扩展名。');
  const existing = await lstat(output).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (existing) throw new Error(`输出已存在，请换一个路径（${output}）。`);

  const plan = previewSchema.parse(JSON.parse(await readFile(cameraFile, 'utf8')));
  const { width, height, fps, frames } = plan;
  const filters = [
    'trim=end_frame=1',
    `scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos:out_color_matrix=bt709`,
    `crop=${width}:${height}`, 'setsar=1', 'format=yuv444p',
    ...(frames > 1 ? [`loop=loop=${frames - 1}:size=1:start=0`] : []),
    `setpts=N/(${fps}*TB)`, cropFilter(plan), 'format=yuv420p',
  ];
  const staging = await mkdtemp(path.join(path.dirname(output), '.motion-preview-'));
  const candidate = path.join(staging, 'preview.mp4');
  try {
    await run('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-xerror', '-nostdin', '-framerate', String(fps), '-i', path.resolve(imageFile),
      '-map', '0:v:0', '-an', '-vf', filters.join(','), '-frames:v', String(frames),
      '-r', String(fps), '-fps_mode', 'cfr', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', candidate,
    ]);
    const { stdout } = await run('ffprobe', [
      '-v', 'error', '-count_frames', '-show_entries',
      'stream=codec_type,codec_name,width,height,pix_fmt,sample_aspect_ratio,avg_frame_rate,nb_read_frames',
      '-of', 'json', candidate,
    ]);
    const { streams } = JSON.parse(stdout);
    const [video] = streams;
    if (streams.length !== 1 || video.codec_type !== 'video' || video.codec_name !== 'h264'
      || video.width !== width || video.height !== height || video.sample_aspect_ratio !== '1:1'
      || video.pix_fmt !== 'yuv420p' || video.avg_frame_rate !== `${fps}/1` || Number(video.nb_read_frames) !== frames) {
      throw new Error('样片实际轨道、画幅、帧率或解码帧数与计划不符。');
    }

    // The temporary file is on the same filesystem. A concurrent writer cannot be overwritten.
    await link(candidate, output);
    return { file: output, width, height, fps, frames };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const usage = 'npx tsx .agents/skills/re0-arc7-comic-video/scripts/render-motion-preview.ts IMAGE CAMERA.json OUTPUT.mp4';
  if (args.length === 1 && args[0] === '--help') console.log(usage);
  else if (args.length !== 3) {
    console.error(usage);
    process.exitCode = 1;
  } else {
    try {
      console.log(JSON.stringify(await renderMotionPreview(args[0], args[1], args[2]), null, 2));
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    }
  }
}
