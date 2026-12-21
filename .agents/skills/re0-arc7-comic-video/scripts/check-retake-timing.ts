import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const time = z.number().nonnegative();
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const span = z.object({ start: time, end: time });
const caption = span.extend({ zh: z.string().min(1), onset: time, release: time })
  .refine(c => c.end > c.start && c.release > c.onset);
const timeline = z.object({
  shots: z.array(z.object({ id: z.string().min(1), captions: z.array(caption) })).nonempty(),
});
const edits = z.array(z.object({
  id: z.string().regex(/^[\p{L}\p{N}_-]+$/u), zh: z.string().trim().min(1),
  start: time, duration: z.number().positive(), sha256: hash,
})).nonempty();
const alignment = z.object({
  id: z.string(), sha256: hash, chars: z.array(span).nonempty(),
});
const readJson = async (file: string): Promise<unknown> => JSON.parse(await readFile(file, 'utf8'));
const ms = (seconds: number) => Math.round(seconds * 1000 + 1e-7);

function replacement(zh: string, part: string, head: boolean, tail: boolean) {
  if (zh === part) return head && tail ? 'full' : undefined;
  if (head && !tail && zh.startsWith(part)) return 'prefix';
  if (tail && !head && zh.endsWith(part)) return 'suffix';
}

// A fixed-length insert can replace the whole line or just one end. Anchor it
// to the voice in the splice window, never to an ASR spelling or subtitle edge.
export async function checkRetakeTiming(cuesFile: string, editsFile: string, asrDir: string) {
  const { shots } = timeline.parse(await readJson(cuesFile));
  const cues = shots.flatMap(s => s.captions.map((c, i) => ({ ...c, shot: s.id, captionIndex: i })));
  const patches = edits.parse(await readJson(editsFile)).sort((a, b) => a.start - b.start);
  const ids = new Set<string>();
  const seen = new Set<typeof cues[number]>();
  const checks = [];
  let previousEnd = 0;
  for (const p of patches) {
    const stop = p.start + p.duration;
    if (ids.has(p.id) || p.start < previousEnd - 1e-9) throw Error(`补录 ${p.id} 编号重复或替换区间重叠。`);
    previousEnd = stop;
    ids.add(p.id);
    const a = alignment.parse(await readJson(path.join(asrDir, p.id + '.json')));
    if (a.id !== p.id || a.sha256 !== p.sha256) throw Error(`补录 ${p.id} 的编号或音频哈希与对齐记录不符。`);
    if (a.chars.some((c, i) => c.start >= c.end || c.end > p.duration + 1e-9 ||
        (i > 0 && c.start < a.chars[i - 1].end - 1e-9))) {
      throw Error(`补录 ${p.id} 的字级时码倒序、重叠或超出替换区间。`);
    }
    const hits = cues.filter(c => c.onset < stop && p.start < c.release);
    if (hits.length !== 1 || seen.has(hits[0])) throw Error(`补录 ${p.id} 无法对应单独一条口播，请按实音重新对齐。`);
    const c = hits[0];
    seen.add(c);
    const head = c.onset >= p.start - 1e-9, tail = c.release <= stop + 1e-9;
    const replaced = replacement(c.zh, p.zh, head, tail);
    if (!replaced) {
      throw Error(`补录 ${p.id} 的文稿与替换位置不符，仅可核对整句、句首或句尾。`);
    }
    const expectedMs = [
      head ? p.start + a.chars[0].start : c.onset,
      tail ? p.start + a.chars.at(-1)!.end : c.release,
    ].map(ms);
    const voiceMs = [c.onset, c.release].map(ms);
    checks.push({
      id: p.id, shot: c.shot, captionIndex: c.captionIndex, zh: c.zh, replaced,
      subtitleMs: [c.start, c.end].map(ms), voiceMs, expectedMs,
      matches: voiceMs.every((t, i) => t === expectedMs[i]),
    });
  }
  return {
    passed: checks.every(c => c.matches), checks, listeningReview: 'required',
    scope: '只比对替换端点。保留端沿用输入值，字幕时间仅供对照，须另核原声和采用音。',
  };
}

const usage = `npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-retake-timing.ts 导出时间表副本.json 补录记录.json 补录对齐目录
用导出时实际采用的口播时码核对等长替换。整句查起止，句首只查起音，句尾只查收音。输入秒，报告毫秒。
对齐目录按补录 id 读取同名 JSON。时码不符返回 2，输入不适用返回 1。保留端和字幕另查，脚本不改原件。`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--help')) console.log(usage);
  else try {
    if (args.length !== 3) throw Error(usage);
    const result = await checkRetakeTiming(args[0], args[1], args[2]);
    console.log(JSON.stringify(result, null, 2));
    if (!result.passed) process.exitCode = 2;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
