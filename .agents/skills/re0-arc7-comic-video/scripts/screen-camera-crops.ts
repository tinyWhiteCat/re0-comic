import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { storyboardFrames } from './check-storyboard-sources.js';

const id = z.string().trim().min(1);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const count = z.int().positive();
const frame = z.int().nonnegative();
const unit = z.number().min(0).max(1);
const key = z.tuple([unit, z.number().min(1), unit, unit]);
const span = z.object({ id, startFrame: frame, endFrame: count });
const timeline = z.object({
  fps: z.number().positive(), frames: count,
  visualShots: z.array(span).nonempty().optional(),
  shots: z.array(z.union([span, z.object({ id, frame, frames: count }).transform(s => ({
    id: s.id, startFrame: s.frame, endFrame: s.frame + s.frames,
  }))])).optional(),
});
const manifest = z.object({
  timeline: hash, script: hash.optional(), fps: z.number().positive().optional(), frames: count.optional(),
  scenes: z.array(z.object({
    id, at: frame, n: count, source: id, sha256: hash, keys: z.array(key).min(2),
    hi: id.optional(), enhanced: hash.optional(), enhancedSize: z.tuple([count, count]).optional(),
  })).nonempty(),
});
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
type Size = [number, number];

async function pngSize(dir: string, name: string, expected: string): Promise<Size> {
  const bytes = await readFile(path.resolve(dir, name));
  if (sha256(bytes) !== expected) throw Error(`${name} 的 SHA-256 与清单不符。`);
  if (bytes.length < 33 || bytes.toString('hex', 0, 16) !== '89504e470d0a1a0a0000000d49484452') {
    throw Error(`${name} 缺少 PNG 文件头或 IHDR。`);
  }
  return z.tuple([count, count]).parse([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]);
}

// The full-frame camera eases crop width (1 / zoom) between keys, not zoom itself.
function cropRatio(keys: z.infer<typeof key>[], u: number) {
  let j = 1;
  while (j < keys.length - 1 && keys[j][0] < u) j++;
  const [a, z0] = keys[j - 1], [b, z1] = keys[j];
  const t = Math.max(0, Math.min(1, (u - a) / (b - a)));
  const p = t * t * (3 - 2 * t);
  return (1 - p) / z0 + p / z1;
}

function outputSize(size: string): Size {
  const match = /^(\d+)x(\d+)$/.exec(size);
  if (!match) throw Error('请按宽x高填写输出尺寸，例如 1920x1080。');
  return [count.parse(Number(match[1])), count.parse(Number(match[2]))];
}

// Before voice alignment there is no camera clock. Measure the cropped, single-frame
// originals, not the contact sheet, a PDF preview or an upscaled export.
export async function screenStoryboardCrops(file: string, size: string, zoom?: number) {
  const [width, height] = outputSize(size);
  const bytes = await readFile(file);
  const frames = storyboardFrames(JSON.parse(bytes.toString()));
  const magnification = z.number().min(1).max(Number.MAX_SAFE_INTEGER / Math.max(width, height));
  const panel = z.object({ id, art: id, artSha256: hash, maxZoom: magnification.optional() });
  const fallback = zoom === undefined ? 1 : magnification.parse(zoom);
  const scenes = [];
  for (const shot of frames) {
    const input = panel.safeParse(shot);
    if (!input.success) throw Error(`第 ${shot.id} 镜请核对单幅原图、SHA-256 与预计最大推近倍数 maxZoom。`);
    const { art, artSha256, maxZoom = fallback } = input.data;
    const source = await pngSize(path.dirname(file), art, artSha256);
    // Fit by cover, then zoom. A portrait source and a wide source have different limiting axes.
    const nativeScale = Math.max(width / source[0], height / source[1]) * maxZoom;
    scenes.push({
      id: input.data.id, source, maxZoom,
      zoomSource: input.data.maxZoom !== undefined ? 'maxZoom' : zoom === undefined ? 'fullFrame' : 'scenario',
      nativeCrop: [Math.round(width / nativeScale), Math.round(height / nativeScale)],
      nativeScale, target: [Math.ceil(width * maxZoom), Math.ceil(height * maxZoom)],
    });
  }
  scenes.sort((a, b) => b.nativeScale - a.nativeScale);
  return {
    storyboardSHA256: sha256(bytes), width, height, scenes,
    needsUpscale: scenes.filter(s => s.nativeScale > 1).map(s => s.id),
    visualReview: 'required',
    scope: '按单幅原图等比铺满估算。fullFrame 只算满幅，scenario 用指定倍数试算。成片按实际采样框另核。',
  };
}

export async function screenCameraCrops(dir: string, size: string) {
  const [width, height] = outputSize(size);
  const [visualBytes, timeBytes] = await Promise.all(
    ['visual/manifest.json', 'timeline.json'].map(name => readFile(path.join(dir, name))),
  );
  const m = manifest.parse(JSON.parse(visualBytes.toString()));
  const t = timeline.parse(JSON.parse(timeBytes.toString()));
  if (m.timeline !== sha256(timeBytes) || (m.fps !== undefined && m.fps !== t.fps) ||
      (m.frames !== undefined && m.frames !== t.frames)) throw Error('相机清单与时间线版本、帧率或总帧数不符。');
  if (m.script && m.script !== sha256(await readFile(path.join(dir, 'visual/camera.ts')))) {
    throw Error('相机脚本已更改，请按当前运镜重新导出清单。');
  }
  const spans = t.visualShots ?? t.shots;
  if (!spans || spans.length !== m.scenes.length) throw Error('相机清单和时间线的镜头数不符。');

  const seen = new Set<string>();
  const counts = { below720: 0, horizontal2x: 0, horizontal3x: 0 };
  const scenes = [];
  let next = 0;
  for (const [i, s] of m.scenes.entries()) {
    const span = spans[i];
    if (seen.has(s.id) || span.id !== s.id || s.at !== next || s.at + s.n > t.frames ||
        span.startFrame !== (spans[i - 1]?.endFrame ?? 0) || span.startFrame >= span.endFrame ||
        (t.visualShots && (span.startFrame !== s.at || span.endFrame !== s.at + s.n))) {
      throw Error(`第 ${s.id} 镜的镜号、顺序或画面区间不符。`);
    }
    seen.add(s.id);
    next += s.n;
    const keys = s.keys;
    if (keys[0][0] !== 0 || keys.at(-1)![0] !== 1 || keys.some(([u], j) => j > 0 && u <= keys[j - 1][0])) {
      throw Error(`第 ${s.id} 镜的关键帧进度须从 0 严格递增至 1。`);
    }
    const source = await pngSize(dir, s.source, s.sha256);
    let sampled = source;
    if (s.hi || s.enhanced || s.enhancedSize) {
      if (!s.hi || !s.enhanced) throw Error(`第 ${s.id} 镜缺少增强图路径或哈希。`);
      sampled = await pngSize(dir, s.hi, s.enhanced);
      if (s.enhancedSize?.some((v, j) => v !== sampled[j])) throw Error(`第 ${s.id} 镜增强图尺寸不符。`);
    }

    // Pre-laps and holds keep the original camera clock when visualShots is absent.
    let min = Infinity, peakFrame = s.at;
    const duration = Math.max(1, span.endFrame - span.startFrame - 1);
    for (let f = s.at; f < next; f++) {
      const ratio = cropRatio(keys, (f - span.startFrame) / duration);
      if (ratio < min) { min = ratio; peakFrame = f; }
      const scale = width / (source[0] * ratio);
      if (source[1] * ratio < 720) counts.below720++;
      if (scale >= 2) counts.horizontal2x++;
      if (scale >= 3) counts.horizontal3x++;
    }
    const crop = (pixels: Size) => pixels.map(v => Math.round(v * min));
    const scale = (pixels: Size) => width / (pixels[0] * min);
    scenes.push({
      id: s.id, peakFrame, seconds: peakFrame / t.fps,
      source, nativeCrop: crop(source), nativeScaleX: scale(source),
      sampled, sampledCrop: crop(sampled), sampledScaleX: scale(sampled),
    });
  }
  if (next !== t.frames || spans.at(-1)!.endFrame !== t.frames) throw Error('画面或时间线未覆盖全片。');
  scenes.sort((a, b) => b.nativeScaleX - a.nativeScaleX);
  return {
    manifestSHA256: sha256(visualBytes), timelineSHA256: m.timeline, cameraSHA256: m.script,
    width, height, fps: t.fps,
    totalFrames: next, counts, scenes, visualReview: 'required',
    frames: scenes.map(s => ({ frame: s.peakFrame, purpose: `第 ${s.id} 镜最大裁切，原图约 ${s.nativeCrop.join('×')}` })),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const command = 'npx tsx .agents/skills/re0-arc7-comic-video/scripts/screen-camera-crops.ts';
  const usage = `${command} 视频版本目录 1920x1080\n${command} --storyboard 分镜.json 1920x1080 [--zoom 1.25]\n分镜逐幅核原始 PNG 和哈希。每幅的 maxZoom 优先，未填用 --zoom 试算，两者都缺时只算满幅。`;
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: {
      storyboard: { type: 'boolean' }, zoom: { type: 'string' }, help: { type: 'boolean' },
    } });
    if (values.help) console.log(usage);
    else {
      if (positionals.length !== 2 || (!values.storyboard && values.zoom !== undefined)) throw Error(usage);
      const [input, size] = positionals;
      const report = values.storyboard
        ? await screenStoryboardCrops(input, size, values.zoom === undefined ? undefined : Number(values.zoom))
        : await screenCameraCrops(input, size);
      console.log(JSON.stringify(report, null, 2));
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
