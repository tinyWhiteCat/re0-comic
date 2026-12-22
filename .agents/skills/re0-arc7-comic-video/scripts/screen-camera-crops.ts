import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { storyboardFrames } from './check-storyboard-sources.js';
import { parseCuts } from './locate-feedback.js';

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
const minimumNativeSize: Size = [1672, 941];

async function pngSize(dir: string, name: string, expected: string): Promise<Size> {
  const bytes = await readFile(path.resolve(dir, name));
  if (sha256(bytes) !== expected) throw Error(`${name} 的 SHA-256 与清单不符。`);
  return readPngSize(bytes, name);
}

function readPngSize(bytes: Buffer, name: string): Size {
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

// Avoid requiring one extra pixel when a decimal zoom lands on an integer boundary.
function pixelsAtZoom(pixels: number, zoom: number) {
  const value = pixels * zoom;
  if (!Number.isFinite(value) || value > Number.MAX_SAFE_INTEGER) throw Error('最大推近倍数超出范围。');
  return Math.ceil(value - 2 * Number.EPSILON * value);
}

// Check each original before camera movement. Scaling to the delivery frame
// belongs to the crop report and visual review, not the native-size floor.
function resolutionCheck() {
  const failures: { id: string; source: Size; required: Size; missingZoom: boolean }[] = [];
  const check = (id: string, source: Size, missingZoom = false) => {
    if (missingZoom || source[0] < minimumNativeSize[0] || source[1] < minimumNativeSize[1]) {
      failures.push({ id, source, required: [...minimumNativeSize], missingZoom });
    }
  };
  return { check, report: () => ({ minimumNative: [...minimumNativeSize], passed: failures.length === 0, failures }) };
}

// Fit by cover before zooming. The limiting edge depends on the aspect ratio.
function estimate(source: Size, width: number, height: number, maxZoom: number) {
  const nativeScale = Math.max(width / source[0], height / source[1]) * maxZoom;
  return {
    source, maxZoom, nativeScale,
    nativeCrop: [Math.round(width / nativeScale), Math.round(height / nativeScale)],
    target: [pixelsAtZoom(width, maxZoom), pixelsAtZoom(height, maxZoom)],
  };
}

// A pilot panel can rule out a layout before the full storyboard exists.
export async function screenSampleCrop(file: string, size: string, zoom: number) {
  const [width, height] = outputSize(size);
  if (!Number.isFinite(zoom) || zoom < 1) throw Error('试裁须用 --zoom 指定最大推近倍数，固定全幅填 1。');
  const bytes = await readFile(file);
  const source = readPngSize(bytes, file);
  const resolution = resolutionCheck();
  resolution.check(path.basename(file), source);
  return {
    sourceSHA256: sha256(bytes), width, height, ...estimate(source, width, height, zoom),
    required: [...minimumNativeSize], resolution: resolution.report(), visualReview: 'required',
    scope: '只核这幅试裁原图的像素。按播放尺寸看细节，送审前另用 --storyboard 核全稿。',
  };
}

// A 972 px panel at 1.35x can yield 719.9999999999999. Ignore arithmetic
// noise at the thresholds without rounding away a real subpixel shortfall.
const atLeast = (value: number, threshold: number) => value >= threshold * (1 - 4 * Number.EPSILON);
const emptyCounts = { below720: 0, horizontal2x: 0, horizontal3x: 0 };
function cropRisks(cropHeight: number, scale: number) {
  const risks: (keyof typeof emptyCounts)[] = [];
  if (!atLeast(cropHeight, 720)) risks.push('below720');
  if (atLeast(scale, 2)) risks.push('horizontal2x');
  if (atLeast(scale, 3)) risks.push('horizontal3x');
  return risks;
}

// Before voice alignment there is no camera clock. Measure the cropped, single-frame
// originals, not the contact sheet, a PDF preview or an upscaled export.
export async function screenStoryboardCrops(file: string, size: string, zoom?: number) {
  const [width, height] = outputSize(size);
  const bytes = await readFile(file);
  const frames = storyboardFrames(JSON.parse(bytes.toString()));
  const magnification = z.number().min(1).max(Number.MAX_SAFE_INTEGER / Math.max(width, height));
  const panel = z.object({
    id, art: id, artSha256: hash, maxZoom: magnification.optional(),
    nativeSize: z.tuple([count, count]).optional(),
    sourceCrop: z.tuple([frame, frame, count, count]).optional(),
  });
  const resolution = resolutionCheck();
  const fallback = zoom === undefined ? 1 : magnification.parse(zoom);
  const counts = { ...emptyCounts };
  const scenes = [];
  for (const shot of frames) {
    const input = panel.safeParse(shot);
    if (!input.success) throw Error(`第 ${shot.id} 镜请核对单幅原图、SHA-256 与预计最大推近倍数 maxZoom。`);
    const { art, artSha256, maxZoom = fallback, nativeSize, sourceCrop } = input.data;
    const png = await pngSize(path.dirname(file), art, artSha256);
    // A larger export cannot restore detail missing in the original panel.
    const source: Size = [
      Math.min(png[0], nativeSize?.[0] ?? png[0], sourceCrop?.[2] ?? png[0]),
      Math.min(png[1], nativeSize?.[1] ?? png[1], sourceCrop?.[3] ?? png[1]),
    ];
    resolution.check(input.data.id, source, input.data.maxZoom === undefined && zoom === undefined);
    const crop = estimate(source, width, height, maxZoom);
    const risks = cropRisks(height / crop.nativeScale, crop.nativeScale);
    for (const risk of risks) counts[risk]++;
    scenes.push({
      id: input.data.id, png, ...crop, risks,
      zoomSource: input.data.maxZoom !== undefined ? 'maxZoom' : zoom === undefined ? 'fullFrame' : 'scenario',
    });
  }
  scenes.sort((a, b) => b.nativeScale - a.nativeScale);
  const priorityReview = scenes.filter(s => s.risks.length).map(s => s.id);
  return {
    storyboardSHA256: sha256(bytes), width, height,
    shotCounts: { total: scenes.length, priorityReview: priorityReview.length, ...counts },
    priorityReview, scenes, resolution: resolution.report(),
    needsUpscale: scenes.filter(s => s.source[0] < s.target[0] || s.source[1] < s.target[1]).map(s => s.id),
    scaleAtLeast2x: scenes.filter(s => s.risks.includes('horizontal2x')).map(s => s.id),
    fullFrameOnly: scenes.filter(s => s.zoomSource === 'fullFrame').map(s => s.id),
    visualReview: 'required',
    scope: '按单幅 PNG、原生尺寸和裁格的较小值核对推近前的尺寸。fullFrame 缺倍数，仅供估算。needsUpscale 只提示放大，仍须实看最紧取景。',
  };
}

// The edit can introduce new poses and reuse one drawing at different zooms.
// Start with the displayed cuts so an incomplete source list cannot pass.
export async function screenCutCrops(file: string, size: string, sources?: string, root = path.dirname(sources ?? file), fps?: number) {
  const [width, height] = outputSize(size);
  const [edit, bytes] = await Promise.all([readFile(file), sources === undefined ? undefined : readFile(sources)]);
  const timeline = parseCuts(JSON.parse(edit.toString()), fps);
  const resolution = resolutionCheck();
  const rows = z.array(z.object({
    key: id, source: id, sourceSha256: hash, sourceSize: z.tuple([count, count]).optional(),
  }));
  const input = bytes ? JSON.parse(bytes.toString()) : [];
  const records = rows.parse(Array.isArray(input) ? input : input?.records);
  const byId = new Map(records.map(row => [row.key, row]));
  if (byId.size !== records.length) throw Error('原图清单中有重复画号。');
  const uses = new Map<string, typeof timeline.cuts>();
  for (const cut of timeline.cuts) {
    if (!bytes) {
      if (!cut.artSha256) throw Error('切镜表缺少原图路径或哈希，请用 --sources 提供原图清单。');
      byId.set(cut.id, { key: cut.id, source: cut.id, sourceSha256: cut.artSha256 });
    }
    const group = uses.get(cut.id);
    if (group) group.push(cut);
    else uses.set(cut.id, [cut]);
  }
  const missing = [...uses.keys()].filter(key => !byId.has(key));
  if (missing.length) throw Error(`切镜表中有 ${missing.length} 幅画缺原图记录，含 ${missing.join('、')}。`);
  const scenes = [];
  for (const [id, cuts] of uses) {
    const { source, sourceSha256, sourceSize } = byId.get(id)!;
    if (cuts.some(c => c.artSha256 && c.artSha256 !== sourceSha256)) {
      throw Error(`画号 ${id} 的原图清单与切镜表 SHA-256 不符。`);
    }
    const pixels = await pngSize(root, source, sourceSha256);
    if (sourceSize?.some((n, i) => n !== pixels[i])) throw Error(`画号 ${id} 的原图尺寸与清单不符。`);
    const intervals = cuts.map(({ startFrame, endFrame, maxZoom, visualId, shotId }) => {
      if (!maxZoom || maxZoom < 1 || maxZoom > Number.MAX_SAFE_INTEGER / Math.max(width, height)) {
        throw Error(`画号 ${id} 在第 ${startFrame} 帧缺少有效的最大推近倍数，请核 maxZoom 或起止倍数。`);
      }
      return { startFrame, endFrame, maxZoom, ...(visualId ? { visualId, shotId } : {}) };
    });
    const peak = intervals.reduce((a, b) => a.maxZoom >= b.maxZoom ? a : b);
    resolution.check(id, pixels);
    scenes.push({ id, ...estimate(pixels, width, height, peak.maxZoom), peak, intervals });
  }
  scenes.sort((a, b) => b.nativeScale - a.nativeScale);
  const cutsSHA256 = sha256(edit);
  return {
    cutsSHA256, sourcesSHA256: bytes ? sha256(bytes) : cutsSHA256, width, height,
    fps: timeline.fps, totalFrames: timeline.frames, cutCount: timeline.cuts.length, artCount: scenes.length,
    scaleAtLeast2x: scenes.filter(s => atLeast(s.nativeScale, 2)).map(s => s.id),
    scenes, resolution: resolution.report(), visualReview: 'required',
    scope: '每幅原图按各段最大倍数估算。peak 是最紧的画段，成片另核实际采样框。',
  };
}

export async function screenCameraCrops(dir: string, size: string) {
  const [width, height] = outputSize(size);
  const resolution = resolutionCheck();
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
  const counts = { ...emptyCounts };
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
      for (const risk of cropRisks(source[1] * ratio, scale)) counts[risk]++;
    }
    resolution.check(s.id, source);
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
    totalFrames: next, counts, scenes, resolution: resolution.report(), visualReview: 'required',
    frames: scenes.map(s => ({ frame: s.peakFrame, purpose: `第 ${s.id} 镜最大裁切，原图约 ${s.nativeCrop.join('×')}` })),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const command = 'npx tsx .agents/skills/re0-arc7-comic-video/scripts/screen-camera-crops.ts';
  const usage = `${command} 视频版本目录 1920x1080
${command} --sample 试裁单幅.png 1920x1080 --zoom 1.08
${command} --storyboard 原图分镜.json 1920x1080 [--zoom 1.25] [--preflight]
${command} --cuts 切镜.json 1920x1080 [--sources 原图.json] [--root 图源根目录] [--fps 24]
单幅原图在增强和运镜前默认至少 ${minimumNativeSize.join('×')}。1920x1080 是视频输出尺寸。推近倍数影响画质估算，不提高原图下限。
逐幅核原图 PNG 和哈希，填 maxZoom，固定全幅填 1，缺省用 --zoom。
--sample 须指定 --zoom，填增强前的单幅或裁格，尺寸不足返回 2。试裁不能替代全稿检查。
--storyboard 缺少倍数或未达默认像素标准时输出 resolution.failures 并以 2 退出。另定分镜尺寸按技能的「分镜原图验收」单独核对，仍须提供倍数。
切镜表和视频版本目录模式只报告估算或实测结果。
priorityReview 列出最紧取景下裁区高度不足 720 像素或放大至少 2 倍的镜号。shotCounts 统计各项命中幅数。
复看顺序不影响送审判定，清晰度仍需按播放尺寸看图判断。
--preflight 仅为 --storyboard 补充缺倍数和放大至少 2 倍的重点实看提示，不改变退出码。输入错误以 1 退出。
scenes 自带 art、sha256 及推近倍数（keys 或 maxZoom）时可省略 --sources，原图路径默认相对切镜表。
其他切镜表逐段填 maxZoom 或单调推拉的起止倍数。用 --sources 提供 key、source、sourceSha256，路径默认相对原图清单。`;
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: {
      sample: { type: 'boolean' }, storyboard: { type: 'boolean' }, zoom: { type: 'string' },
      preflight: { type: 'boolean' }, help: { type: 'boolean' },
      cuts: { type: 'boolean' }, sources: { type: 'string' }, root: { type: 'string' }, fps: { type: 'string' },
    } });
    if (values.help) console.log(usage);
    else {
      if (positionals.length !== 2 || [values.sample, values.storyboard, values.cuts].filter(Boolean).length > 1 ||
          (values.preflight && !values.storyboard) ||
          (!values.storyboard && !values.sample && values.zoom !== undefined) ||
          (values.cuts ? values.sources === '' : [values.sources, values.root, values.fps].some(v => v !== undefined))) {
        throw Error(usage);
      }
      const [input, size] = positionals;
      let report;
      if (values.sample) {
        report = await screenSampleCrop(input, size, Number(values.zoom));
        if (!report.resolution.passed) {
          console.error(`试裁单幅仅有 ${report.source.join('×')}，默认规格需要 ${report.required.join('×')}。请先减格或单独出图。`);
          process.exitCode = 2;
        }
      } else if (values.cuts) {
        report = await screenCutCrops(input, size, values.sources, values.root, values.fps === undefined ? undefined : Number(values.fps));
      } else if (values.storyboard) {
        report = await screenStoryboardCrops(input, size, values.zoom === undefined ? undefined : Number(values.zoom));
        const { scenes, scaleAtLeast2x, fullFrameOnly, resolution } = report;
        if (!resolution.passed) {
          console.error(`按默认规格暂不能送审。${resolution.failures.length} 幅原图不足 ${minimumNativeSize.join('×')} 或缺少最大推近倍数，详见 resolution.failures。`);
          process.exitCode = 2;
        }
        if (values.preflight) {
          const worst = scenes[0];
          if (scaleAtLeast2x.length) console.error(
            `放大至少 2 倍的原画有 ${scaleAtLeast2x.length}/${scenes.length} 幅。第 ${worst.id} 镜需放大约 ${worst.nativeScale.toFixed(2)} 倍，` +
            `取景约 ${worst.nativeCrop.join('×')}。按成片尺寸重点实看，镜号见 scaleAtLeast2x。`,
          );
          if (fullFrameOnly.length) console.error(
            `${fullFrameOnly.length} 幅仅按满幅估算，镜号见 fullFrameOnly。请填 maxZoom 或用 --zoom 指定缺省倍数，保持满幅填 1。`,
          );
        }
      } else {
        report = await screenCameraCrops(input, size);
      }
      console.log(JSON.stringify(report, null, 2));
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
