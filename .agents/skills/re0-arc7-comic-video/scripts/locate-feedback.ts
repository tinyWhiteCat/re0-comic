import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';

const id = z.string().trim().min(1);
const frame = z.int().nonnegative();
const positive = z.number().positive();
const zoom = positive.optional();
const base = z.object({
  id, art: id.optional(), shotId: id.optional(),
  maxZoom: zoom, z0: zoom, z1: zoom, a: zoom, b: zoom,
});
const segment = base.extend({ f: frame, end: frame });
const span = base.extend({ startFrame: frame, endFrame: frame });
const shotLength = z.int().positive().optional();
export const shotRangeSchema = z.object({
  id, startFrame: frame.optional(), endFrame: frame.optional(),
  frame: frame.optional(), count: shotLength, frames: shotLength,
}).transform((s, ctx) => {
  const n = s.count ?? s.frames;
  const { startFrame, endFrame } = s.frame !== undefined && n !== undefined
    ? { startFrame: s.frame, endFrame: s.frame + n } : s;
  if (startFrame === undefined || endFrame === undefined || endFrame <= startFrame || !Number.isSafeInteger(endFrame) ||
      [s.startFrame, s.frame].some(f => f !== undefined && f !== startFrame) ||
      (s.endFrame !== undefined && s.endFrame !== endFrame) ||
      [s.count, s.frames].some(v => v !== undefined && v !== endFrame - startFrame)) {
    ctx.addIssue({ code: 'custom', message: `请核对第 ${s.id} 镜的起止帧和帧数，各字段须完整且一致。` });
    return z.NEVER;
  }
  return { id: s.id, startFrame, endFrame };
});
const percent = z.number().min(0).max(100);
const scene = z.object({
  id, visualId: id, art: id, sha256: z.string().regex(/^[a-f0-9]{64}$/i).toLowerCase(),
  frame, endFrame: frame, maxZoom: z.number().min(1).optional(),
  keys: z.array(z.tuple([z.number().min(1), percent, percent])).nonempty().optional(),
});
const boardShot = z.object({ id, f0: frame, f1: frame, frames: z.array(segment).nonempty() });
const header = z.looseObject({
  fps: positive.optional(), frames: z.int().positive().optional(),
});

function cut(input: z.infer<typeof base>, startFrame: number, endFrame: number, shotId = input.shotId) {
  const { a, b, z0, z1, maxZoom } = input;
  if ((a === undefined) !== (b === undefined) || (z0 === undefined) !== (z1 === undefined)) {
    throw Error(`${input.id} 缺少起点或终点的缩放倍数。`);
  }
  const largest = Math.max(maxZoom ?? 0, a ?? 0, b ?? 0, z0 ?? 0, z1 ?? 0);
  return { id: input.art ?? input.id, startFrame, endFrame, shotId, maxZoom: largest || undefined };
}

type Cut = ReturnType<typeof cut> & { visualId?: string; artSha256?: string; drawingCount?: number };

function readCuts(input: z.infer<typeof header>): Cut[] {
  const { visualShots, segments, list, shots, scenes } = input;
  if ([visualShots, segments, list, scenes].filter(v => v !== undefined).length > 1) throw Error('有多份画面清单，请只保留一份。');
  if (scenes !== undefined) {
    // A shot can contain multiple drawings, and a drawing may return under a different filename.
    const visuals = new Set<string>(), hashes = new Map<string, string>();
    return z.array(scene).nonempty().parse(scenes).map(s => {
      if (visuals.has(s.visualId)) throw Error(`重复画段 ${s.visualId}。`);
      visuals.add(s.visualId);
      const name = path.normalize(s.art);
      if (hashes.has(name) && hashes.get(name) !== s.sha256) throw Error(`${s.art} 对应多个 SHA-256，请核对原图版本。`);
      hashes.set(name, s.sha256);
      const maxZoom = s.keys?.reduce((max, [z]) => Math.max(max, z), s.maxZoom ?? 1) ?? s.maxZoom;
      return {
        id: s.art, shotId: s.id, visualId: s.visualId, artSha256: s.sha256,
        startFrame: s.frame, endFrame: s.endFrame, maxZoom,
      };
    });
  }
  if (segments !== undefined || list !== undefined) {
    return z.array(segment).nonempty().parse(segments === undefined ? list : segments)
      .map(s => cut(s, s.f, s.end));
  }
  if (visualShots !== undefined) {
    return z.array(span).nonempty().parse(visualShots).map(s => cut(s, s.startFrame, s.endFrame));
  }
  if (!Array.isArray(shots) || !shots.length) throw Error('缺少画面清单。');
  if (!Array.isArray(shots[0]?.frames)) {
    // Adopted video timelines retain speech metadata alongside their frame-counted cuts.
    if (shots.some(s => (s?.words || s?.chars) &&
      !(s.frame !== undefined && s.count !== undefined && typeof s.videoSource === 'string' && s.videoSource.trim()))) {
      throw Error('shots 含配音字时，请用实际切镜表或补上 visualShots。');
    }
    // A counted timeline stores one row per shot, even when captions overlap cuts.
    const seen = new Set<string>();
    return z.array(base.and(shotRangeSchema)).parse(shots).map((s, i) => {
      if (shots[i].frame !== undefined) {
        if (seen.has(s.id)) throw Error(`重复镜号 ${s.id}。`);
        if (s.shotId !== undefined && s.shotId !== s.id) throw Error(`第 ${s.id} 镜与 shotId 不符。`);
        seen.add(s.id);
      }
      const range = cut(s, s.startFrame, s.endFrame, s.shotId ?? s.id);
      const drawings = shots[i].drawings;
      return Array.isArray(drawings) && drawings.length > 1 ? { ...range, drawingCount: drawings.length } : range;
    });
  }
  return z.array(boardShot).parse(shots).flatMap(s => {
    if (s.frames[0].f !== s.f0 || s.frames.at(-1)!.end !== s.f1 ||
        s.frames.some(c => c.shotId !== undefined && c.shotId !== s.id)) {
      throw Error(`第 ${s.id} 镜与镜内画段不符。`);
    }
    return s.frames.map(c => cut(c, c.f, c.end, s.id));
  });
}

export function parseCuts(data: unknown, fps?: number) {
  const input = header.parse(data);
  if (fps !== undefined && input.fps !== undefined && fps !== input.fps) throw Error('帧率与时间线不符。');
  fps ??= input.fps;
  if (!fps || !positive.safeParse(fps).success) throw Error('请用 --fps 指定这版成片的恒定帧率。');
  const cuts = readCuts(input);
  let end = 0;
  for (const c of cuts) {
    if (c.startFrame !== end || c.endFrame <= c.startFrame) throw Error(`${c.id} 画段为空、重叠或缺帧。`);
    end = c.endFrame;
  }
  if (input.frames !== undefined && input.frames !== end) throw Error('画面清单与总帧数不符。');
  return { fps, frames: end, cuts };
}

type Timeline = { file: string; version: string; fps?: number; cutsSha256?: string };

async function readTimeline({ file, version, fps: rate, cutsSha256 }: Timeline) {
  if (!file?.trim() || !version?.trim()) throw Error('请提供切镜表路径和版本。');
  const bytes = await readFile(file);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (cutsSha256 !== undefined && sha256 !== cutsSha256.toLowerCase()) throw Error(`切镜表 SHA-256 与 ${version} 记录不符。`);
  const data = JSON.parse(bytes.toString());
  const declared = typeof data?.version === 'string' ? data.version.trim() : '';
  if (/^V\d+(?:\.\d+)*$/i.test(declared) && version.trim().toUpperCase() !== declared.toUpperCase()) {
    throw Error(`指定版本 ${version} 与时间线版本 ${declared} 不符。`);
  }
  const { fps, frames: totalFrames, cuts } = parseCuts(data, rate);
  const episode = typeof data?.episode === 'string' ? data.episode.trim() : '';
  return { file, version, sha256, fps, totalFrames, cuts, episode };
}

// Contiguous panels can make up one shot. A later replay is a separate occurrence.
function shotRange(cuts: Cut[], id: string) {
  const parts = cuts.filter(c => c.shotId === id);
  if (!parts.length || parts.some((c, i) => i > 0 && parts[i - 1].endFrame !== c.startFrame)) return;
  return { startFrame: parts[0].startFrame, endFrame: parts.at(-1)!.endFrame };
}

function seekTime(frame: number, fps: number) {
  // Round up so seeking to the displayed millisecond won't land on the preceding frame.
  const ms = Math.ceil(frame * 1000 / fps);
  return [Math.floor(ms / 60000), Math.floor(ms / 1000) % 60].map(n => String(n).padStart(2, '0')).join(':')
    + '.' + String(ms % 1000).padStart(3, '0');
}

export async function locateFeedback(file: string, version: string, times: string[], rate?: number,
  videoSha256?: string, cutsSha256?: string, target?: Timeline) {
  if (!version?.trim() || !times.length) throw Error('请提供反馈对应的版本和至少一个时码。');
  if (videoSha256 !== undefined && !/^[a-f0-9]{64}$/i.test(videoSha256)) throw Error('请提供这版成片的完整 SHA-256。');
  const { sha256, fps, totalFrames, cuts, episode } = await readTimeline({ file, version, fps: rate, cutsSha256 });
  const frames: { frame: number; purpose: string }[] = [];
  const matches = times.map(time => {
    const m = /^(\d+):([0-5]\d)(?:\.(\d{1,3}))?$/.exec(time);
    if (!m) throw Error(`时码 ${time} 无效，请用 分:秒 或 分:秒.毫秒。`);
    const ms = (Number(m[1]) * 60 + Number(m[2])) * 1000 + Number((m[3] ?? '').padEnd(3, '0'));
    const frame = Math.floor(ms * fps / 1000);
    const i = cuts.findIndex(c => c.startFrame <= frame && frame < c.endFrame);
    if (i < 0) throw Error(`${time} 超出这版时间线。`);
    const current = cuts[i];
    // Consecutive camera moves on one drawing can hide the next pose.
    const sameDrawing = (c: Cut) => current.artSha256 ? c.artSha256 === current.artSha256 : c.id === current.id;
    const previous = cuts.slice(0, i).findLast(c => !sameDrawing(c)) ?? null;
    const next = cuts.slice(i + 1).find(c => !sameDrawing(c)) ?? null;
    const sameArt = cuts.filter(c => c !== current && sameDrawing(c));
    function sample(frame: number, label: string, c: Cut) {
      frames.push({ frame, purpose: `${version} ${time} · ${label} ${c.visualId ?? c.id}` });
    }
    if (previous) sample(previous.endFrame - 1, '前图', previous);
    if (frame !== current.startFrame) sample(current.startFrame, '段首', current);
    sample(frame, '反馈位置', current);
    if (frame !== current.endFrame - 1) sample(current.endFrame - 1, '段尾', current);
    if (next) sample(next.startFrame, '后图', next);
    for (const c of sameArt) sample(c.startFrame, '复用', c);
    return { time, frame, previous, current, next, sameArt };
  });
  let note = cuts[0].artSha256
    ? '按 scenes 声明的原图 SHA-256 找复用段。另核实际文件、裁切和叠画。'
    : '只按画面分段定位。使用普通 shots 时，先核对每段是否对应实际切画。';
  if (matches.some(m => m.current.drawingCount)) {
    note += ' 命中含多幅画的镜头，drawingCount 仅为素材数。按成片另核镜内换图、叠画和复用。';
  }
  const expectedVideo = { fps, totalFrames, sha256: videoSha256?.toLowerCase() };
  const report = { version, file, sha256, fps, totalFrames, expectedVideo, matches, frames, note };
  if (!target) return report;
  const { cuts: newer, episode: targetEpisode, ...info } = await readTimeline(target);
  if (episode && targetEpisode && episode !== targetEpisode) {
    throw Error(`反馈版与目标版的节号不符（${episode}、${targetEpisode}），不能按镜号匹配。`);
  }
  const ranges = matches.map(({ time, current: { shotId } }) => {
    if (!shotId) return { time, issue: '反馈画段缺少镜号。' };
    if (!shotRange(cuts, shotId)) return { time, shotId, issue: '反馈版有多处同名镜头。' };
    const range = shotRange(newer, shotId);
    if (!range) return { time, shotId, issue: '目标版缺少该镜号或有多处同名镜头。' };
    return { time, shotId, ...range, startTime: seekTime(range.startFrame, info.fps), endTime: seekTime(range.endFrame, info.fps) };
  });
  return { ...report, target: { ...info, matches: ranges,
    note: '按同一节的稳定镜号列出回看区间，含首帧、不含末端，时码向上取整到毫秒。拆镜或重编号后须核对台词和动作。具体动作落点需看画面。顶层抽帧请求仍对应反馈版。' } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const help = '用法  npx tsx .agents/skills/re0-arc7-comic-video/scripts/locate-feedback.ts 切镜.json --version V1 [--fps 24] [--cuts-sha256 切镜表哈希] [--video-sha256 成片哈希] 04:02 07:03.125\n' +
    '用反馈版恒定帧率成片的 scenes、segments、list、shots[].frames 或 visualShots / shots。帧号从 0 起，含起帧不含结束帧。scenes 按原图 SHA-256 查复用。\n' +
    '普通 shots 支持 startFrame/endFrame、frame/count 或 frame/frames。含配音字时只接受带 videoSource 的 frame/count 或单独的画面清单。\n' +
    '可加 --target 新版切镜.json --target-version V2 [--target-fps 24] [--target-cuts-sha256 新版切镜表哈希]，按稳定镜号找回看区间。';
  try {
    const { values, positionals: [file, ...times] } = parseArgs({ allowPositionals: true, options: {
      version: { type: 'string' }, fps: { type: 'string' }, 'video-sha256': { type: 'string' },
      'cuts-sha256': { type: 'string' }, help: { type: 'boolean' },
      target: { type: 'string' }, 'target-version': { type: 'string' },
      'target-fps': { type: 'string' }, 'target-cuts-sha256': { type: 'string' },
    } });
    if (values.help) console.log(help);
    else if (!file || !values.version || !times.length) throw Error(help);
    else {
      const target = values.target && values['target-version'] ? {
        file: values.target, version: values['target-version'], cutsSha256: values['target-cuts-sha256'],
        fps: values['target-fps'] === undefined ? undefined : Number(values['target-fps']),
      } : undefined;
      if (!target && Object.keys(values).some(k => k.startsWith('target'))) throw Error('请同时指定 --target 和 --target-version。');
      console.log(JSON.stringify(await locateFeedback(file, values.version, times,
        values.fps === undefined ? undefined : Number(values.fps), values['video-sha256'], values['cuts-sha256'], target), null, 2));
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
