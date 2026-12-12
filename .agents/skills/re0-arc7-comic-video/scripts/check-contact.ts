import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { z } from 'zod';

const index = z.int().nonnegative();
const transform = z.tuple([z.number().positive(), z.number(), z.number()]);
const region = z.tuple([index, index, index, index]);
const plan = z.strictObject({
  startFrame: index,
  transforms: z.array(transform).min(1),
  regions: z.record(z.string().regex(/\S/), region),
});
const radius = 3;

// Transform pixel centres, then search for residual motion in output pixels.
function measure(image: PNG, plane: Buffer, width: number, [scale, tx, ty]: z.infer<typeof transform>,
  [x0, y0, x1, y1]: z.infer<typeof region>, label: string) {
  if (x0 >= x1 || y0 >= y1 || x1 > image.width || y1 > image.height) throw Error(`${label} 的原图范围无效。`);
  const positions: number[] = [], reference: number[] = [];
  let min = 255, max = 0;
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const u = Math.round((x + 0.5) * scale + tx - 0.5);
      const v = Math.round((y + 0.5) * scale + ty - 0.5);
      if (u < radius || u >= width - radius || v < radius || v >= plane.length / width - radius) {
        throw Error(`${label} 的搜索范围超出视频画面。`);
      }
      const i = (y * image.width + x) * 4, rgb = image.data;
      if (rgb[i + 3] !== 255) throw Error(`${label} 含透明像素，请使用与成片底色一致的原图。`);
      const luma = 16 + (rgb[i] * 0.2126 + rgb[i + 1] * 0.7152 + rgb[i + 2] * 0.0722) * 219 / 255;
      min = Math.min(min, luma);
      max = Math.max(max, luma);
      positions.push(v * width + u);
      reference.push(luma);
    }
  }
  if (max - min < 1) throw Error(`${label} 缺少可匹配的亮度纹理。`);
  let dx = 0, dy = 0, mae = 0, best = Infinity, tied = false;
  for (let j = -radius; j <= radius; j++) {
    for (let i = -radius; i <= radius; i++) {
      const offset = j * width + i;
      let loss = 0;
      for (let k = 0; k < positions.length; k++) loss += Math.abs(plane[positions[k] + offset] - reference[k]);
      loss /= positions.length;
      if (i === 0 && j === 0) mae = loss; // Error at the expected position, before local realignment.
      if (loss < best) {
        best = loss; dx = i; dy = j; tied = false;
      } else if (loss === best) tied = true;
    }
  }
  if (tied) throw Error(`${label} 有多个相同的最佳匹配，请换用有辨识度的区域。`);
  return { dx, dy, mae: +mae.toFixed(3) };
}

export async function checkContact(video: string, reference: string, config: unknown) {
  const { startFrame, transforms, regions } = plan.parse(config);
  const names = Object.keys(regions);
  if (!names.length || names.includes('frame')) throw Error('须指定检测区域，区域名不能是 frame。');
  const input = path.resolve(video);
  const [stream] = JSON.parse(execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'V:0', '-show_entries', 'stream=width,height,pix_fmt,color_range,color_space',
    '-of', 'json', input,
  ], { encoding: 'utf8' })).streams;
  if (!stream?.width || !stream.height || !/^yuv(420|422|444)p$/.test(stream.pix_fmt) ||
      stream.color_range !== 'tv' || stream.color_space !== 'bt709') {
    throw Error('请使用标明 BT.709 和有限范围的 8 位 YUV 视频。');
  }
  const image = PNG.sync.read(readFileSync(reference));
  const plane = Buffer.alloc(stream.width * stream.height);
  const stats = Object.fromEntries(names.map(name => [name, { maxOffsetPx: 0, maxLumaError: 0 }]));
  const all = [];
  const decoder = spawn('ffmpeg', [
    '-v', 'error', '-nostdin', '-xerror', '-threads', '1', '-filter_threads', '1', '-noautorotate', '-i', input, '-map', '0:V:0',
    '-vf', `trim=start_frame=${startFrame}:end_frame=${startFrame + transforms.length},extractplanes=y`,
    '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  let diagnostic = '';
  decoder.stderr.setEncoding('utf8').on('data', chunk => { diagnostic = (diagnostic + chunk).slice(-2048); });
  const closed = once(decoder, 'close').catch(() => [-1]);
  let used = 0;
  try {
    for await (const chunk of decoder.stdout) {
      for (let pos = 0; pos < chunk.length;) {
        const copied = chunk.copy(plane, used, pos);
        used += copied;
        pos += copied;
        if (used < plane.length) continue;
        used = 0;
        const frame: number = startFrame + all.length;
        const measurements = names.map(name => {
          const result = measure(image, plane, stream.width, transforms[all.length], regions[name], `第 ${frame} 帧 ${name}`);
          const summary = stats[name];
          summary.maxOffsetPx = Math.max(summary.maxOffsetPx, Math.hypot(result.dx, result.dy));
          summary.maxLumaError = Math.max(summary.maxLumaError, result.mae);
          return [name, result] as const;
        });
        all.push({ frame, ...Object.fromEntries(measurements) });
      }
    }
    if ((await closed)[0] !== 0 || used || all.length !== transforms.length) throw Error('视频解码失败或请求的帧不全。' + diagnostic);
  } finally {
    if (decoder.exitCode === null) decoder.kill();
  }
  return { startFrame, regions, stats, all };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [video, reference, file] = process.argv.slice(2);
    if (process.argv.length !== 5) throw Error('用法 npx tsx check-contact.ts 片段.mp4 到位原图.png 配置.json');
    console.log(JSON.stringify(await checkContact(video, reference, JSON.parse(readFileSync(file, 'utf8'))), null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
