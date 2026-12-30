import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const id = z.string().trim().min(1);
const frame = z.int().nonnegative();
const count = z.int().positive();
const part = z.object({ from: frame, to: count, asset: id });
const shot = z.object({ id, parts: z.array(part).nonempty().optional() });
const film = z.object({
  fps: z.number().positive(), frames: count,
  shots: z.array(z.union([
    shot.extend({ startFrame: frame, frames: count }),
    shot.extend({ frame, count }).transform(s => ({ ...s, startFrame: s.frame, frames: s.count })),
  ])).nonempty(),
});
const layout = z.object({
  story: z.array(z.object({ id, frames: count, page: count.optional() })).nonempty(),
});
const art = z.object({
  trace: z.array(z.object({
    id, stills: z.array(z.object({
      absolute: frame, frame: frame.optional(), at: id.optional(), asset: id.optional(),
    })).nonempty(),
  })).nonempty(),
});

function stamp(frame: number, fps: number) {
  const ms = Math.round(frame * 1000 / fps);
  const pad = (n: number, length = 2) => String(n).padStart(length, '0');
  return `${pad(Math.floor(ms / 60000))}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
}

// Inspect the layout's reading order. Sorting here would hide hero-first inversions.
export function checkStillOrder(timeline: unknown, published: unknown, artwork: unknown) {
  const { shots, fps, frames } = film.parse(timeline);
  const { story } = layout.parse(published);
  const { trace } = art.parse(artwork);
  const issues: string[] = [];
  if (story.length !== shots.length || trace.length !== shots.length) {
    issues.push(`镜数不符。成片 ${shots.length} 镜，发布稿 ${story.length} 镜，选图 ${trace.length} 镜。`);
  }
  const seen = new Set<string>();
  let end = 0, checked = 0, page = 0;
  for (const [i, { id, startFrame, frames: length, parts }] of shots.entries()) {
    const row = story[i], picks = trace[i];
    const where = `第 ${id} 镜${row?.page ? '（第 ' + row.page + ' 页）' : ''}`;
    if (seen.has(id)) issues.push(where + '镜号重复。');
    seen.add(id);
    if (startFrame !== end) issues.push(where + '起始帧与上段不衔接。');
    end = startFrame + length;
    if (row?.id !== id || picks?.id !== id) {
      issues.push(where + '镜号或顺序与成片不符。');
      continue;
    }
    if (row.frames !== length) issues.push(where + '发布稿帧数与成片不符。');
    if (row.page !== undefined && row.page < page) issues.push(where + '页序倒置。');
    page = row.page ?? page;
    let prev = -1;
    for (const [j, still] of picks.stills.entries()) {
      checked++;
      const at = still.absolute, local = at - startFrame, label = `${where}第 ${j + 1} 图（全片第 ${at} 帧）`;
      if (at <= prev) issues.push(label + `与前图倒序或重复，前图为第 ${prev} 帧。`);
      prev = at;
      if (local < 0 || at >= end) issues.push(label + `越界，本镜为 [${startFrame}, ${end})。`);
      if (still.frame !== undefined && still.frame !== local) issues.push(label + '镜内帧号不符。');
      if (still.at !== undefined && still.at !== stamp(at, fps)) issues.push(label + '图注时码应为 ' + stamp(at, fps) + '。');
      if (parts && still.asset !== undefined &&
          !parts.some(p => p.from <= local && local < p.to && p.asset === still.asset)) {
        issues.push(label + '所标画面与该帧采用的分段不符。');
      }
    }
    for (const { from, to, asset } of parts ?? []) {
      if (!picks.stills.some(s => s.absolute >= startFrame + from && s.absolute < startFrame + to)) {
        issues.push(where + `漏选 ${asset}（镜内 [${from}, ${to})）。`);
      }
    }
  }
  if (end !== frames) issues.push('末镜结束帧与全片帧数不符。');
  return { passed: !issues.length, checked, issues, scope: '仅核排版前选图清单，导出后另核实际图序与画面内容。' };
}

const usage = `npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-still-order.ts timeline.json shots.json art.json
成片提供 fps、frames 及 shots[].{id,startFrame,frames}（也支持 frame、count），发布稿提供 story[].{id,frames,page?}。
按页内阅读顺序列 trace[].{id,stills:[{absolute,frame?,at?,asset?}]}。absolute 是从零起算的全片帧号，frame 为镜内帧号，at 用 MM:SS.mmm。
有 parts 时每段 [from,to) 至少一幅。只读，选图问题返回 2，输入错误返回 1。`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--help')) console.log(usage);
  else try {
    if (args.length !== 3) throw Error(usage);
    const [timeline, shots, art] = await Promise.all(args.map(async file => JSON.parse(await readFile(file, 'utf8'))));
    const report = checkStillOrder(timeline, shots, art);
    console.log(JSON.stringify(report, null, 2));
    if (!report.passed) process.exitCode = 2;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
