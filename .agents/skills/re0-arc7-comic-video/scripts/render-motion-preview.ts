import { execFile } from 'node:child_process';
import { link, lstat, mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);

export type Preview = {
  width: number;
  height: number;
  fps: number;
  frames: number;
  camera: {
    startZoom: number;
    endZoom: number;
    startCenter: [number, number];
    endCenter: [number, number];
    motionWindow: [number, number];
    easing: 'smoothstep';
  };
};

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function isNormal(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

function parsePoint(value: unknown, label: string): [number, number] {
  if (!Array.isArray(value) || value.length !== 2 || !isNormal(value[0]) || !isNormal(value[1])) {
    throw new Error(`${label} 必须是两个 0 到 1 之间的坐标。`);
  }
  return [value[0], value[1]];
}

function parsePreview(raw: unknown): Preview {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('相机配置必须是 JSON 对象。');
  }
  const obj = raw as Record<string, unknown>;
  if (!isPositiveInt(obj.width) || obj.width % 2 !== 0 || !isPositiveInt(obj.height) || obj.height % 2 !== 0) {
    throw new Error('画幅边长必须是正偶数。');
  }
  if (!isPositiveInt(obj.fps) || !isPositiveInt(obj.frames)) {
    throw new Error('帧率和帧数必须是正整数。');
  }
  if (!obj.camera || typeof obj.camera !== 'object' || Array.isArray(obj.camera)) {
    throw new Error('缺少 camera 参数对象。');
  }
  const cam = obj.camera as Record<string, unknown>;
  if (typeof cam.startZoom !== 'number' || !Number.isFinite(cam.startZoom) || cam.startZoom < 1 ||
      typeof cam.endZoom !== 'number' || !Number.isFinite(cam.endZoom) || cam.endZoom < 1) {
    throw new Error('缩放倍数必须大于或等于 1。');
  }
  const startCenter = parsePoint(cam.startCenter, 'startCenter');
  const endCenter = parsePoint(cam.endCenter, 'endCenter');
  const motionWindow = parsePoint(cam.motionWindow, 'motionWindow');
  if (motionWindow[0] >= motionWindow[1]) {
    throw new Error('运镜开始进度必须小于结束进度。');
  }
  if (cam.easing !== 'smoothstep') {
    throw new Error('easing 目前仅支持 smoothstep。');
  }
  return {
    width: obj.width,
    height: obj.height,
    fps: obj.fps,
    frames: obj.frames,
    camera: {
      startZoom: cam.startZoom,
      endZoom: cam.endZoom,
      startCenter,
      endCenter,
      motionWindow,
      easing: 'smoothstep',
    },
  };
}

function cropFilter({ camera, frames }: Preview): string {
  const [start, end] = camera.motionWindow;
  // The perspective filter counts its first incoming frame as one.
  const progress = `clip(((in-1)/${Math.max(1, frames - 1)}-${start})/(${end}-${start}),0,1)`;
  const eased = `${progress}*${progress}*(3-2*${progress})`;
  const interpolate = (from: number, to: number) => `(${from}+(${to}-${from})*(${eased}))`;
  const zoom = interpolate(camera.startZoom, camera.endZoom);
  const x = interpolate(camera.startCenter[0], camera.endCenter[0]);
  const y = interpolate(camera.startCenter[1], camera.endCenter[1]);

  // The destination canvas samples this bounded rectangle in the aspect-matched source.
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

  const plan = parsePreview(JSON.parse(await readFile(cameraFile, 'utf8')));
  const { width, height, fps, frames } = plan;
  const resolvedImage = path.resolve(imageFile);

  const probeOut = await run('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height', '-of', 'json', resolvedImage,
  ]);
  const srcStream = (JSON.parse(probeOut.stdout) as { streams?: Array<{ width?: number; height?: number }> }).streams?.[0];
  if (!srcStream?.width || !srcStream?.height) throw new Error('无法读取输入原图尺寸。');

  // Preserve native high-resolution detail above output dimensions so zoom > 1 samples real source pixels
  // instead of upscaling a pre-downscaled 1080p frame. Cap intermediate canvas at 2.5x output dimensions.
  const maxZoom = Math.max(plan.camera.startZoom, plan.camera.endZoom);
  const coverScale = Math.max(width / srcStream.width, height / srcStream.height);
  const canvasFactor = Math.max(1, Math.min(1 / coverScale, Math.min(2.5, Math.max(2, maxZoom * 1.25))));
  const canvasW = Math.max(width, Math.floor((width * canvasFactor) / 2) * 2);
  const canvasH = Math.max(height, Math.floor((height * canvasFactor) / 2) * 2);
  const needsPostScale = canvasW !== width || canvasH !== height;

  const filters = [
    'trim=end_frame=1',
    `scale=${canvasW}:${canvasH}:force_original_aspect_ratio=increase:flags=lanczos:out_color_matrix=bt709`,
    `crop=${canvasW}:${canvasH}`, 'setsar=1', 'format=yuv444p',
    ...(frames > 1 ? [`loop=loop=${frames - 1}:size=1:start=0`] : []),
    `setpts=N/(${fps}*TB)`, cropFilter(plan),
    ...(needsPostScale ? [`scale=${width}:${height}:flags=lanczos`] : []),
    'format=yuv420p',
  ];
  const staging = await mkdtemp(path.join(path.dirname(output), '.motion-preview-'));
  const candidate = path.join(staging, 'preview.mp4');
  try {
    await run('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-xerror', '-nostdin', '-framerate', String(fps), '-i', resolvedImage,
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
      console.log(JSON.stringify(await renderMotionPreview(args[0]!, args[1]!, args[2]!), null, 2));
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    }
  }
}
