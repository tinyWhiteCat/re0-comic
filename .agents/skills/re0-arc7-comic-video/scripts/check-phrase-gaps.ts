import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const second = z.number().nonnegative();
const unit = z.object({
  char: z.string().refine(c => [...c].length === 1),
  start: second,
  end: second,
});
const word = unit.omit({ start: true }).extend({ t: second })
  .transform(({ t, char, end }) => ({ start: t, char, end }));
const timeline = z.object({
  shots: z.array(z.object({ id: z.string().trim().min(1), chars: z.unknown().optional(), words: z.unknown().optional() })),
});

export function checkPhraseGaps(input: unknown, id: string, phrase: string, maxGapMs: number) {
  const letters = [...phrase];
  if (letters.length < 2 || /\s/u.test(phrase)) throw Error('请指定至少两个字的连续短语。');
  if (!Number.isFinite(maxGapMs) || maxGapMs < 0) throw Error('字间隔上限须为非负毫秒数。');
  const matches = timeline.parse(input).shots.filter(s => s.id === id);
  if (matches.length !== 1) throw Error('配音段 ID ' + id + ' 缺失或重复。');
  const { chars, words } = matches[0];
  if (chars !== undefined && words !== undefined) throw Error('同一配音段请只提供一套字级时码。');
  const parsed = chars !== undefined ? z.array(unit).safeParse(chars) : z.array(word).safeParse(words);
  if (!parsed.success) throw Error(id + ' 需逐字提供 char、起点 start 或 t 和实测字尾 end，单位秒。');
  const times = parsed.data;
  if (times.some((w, i) => w.end <= w.start || (i && w.start < times[i - 1].end - 1e-9))) {
    throw Error(id + ' 字级时码倒序、重叠或时长无效。');
  }

  const checks = times.flatMap((_, i) => {
    if (!letters.every((c, k) => times[i + k]?.char === c)) return [];
    const gaps = letters.slice(1).map((right, k) => {
      const { char: left, end } = times[i + k];
      const { start } = times[i + k + 1];
      // Round to microseconds so floating point noise cannot flag an exact limit.
      const gapMs = Math.round((start - end) * 1e6) / 1000;
      return { left, right, end, start, gapMs, overLimit: gapMs > maxGapMs };
    });
    return [{ charIndex: i, gaps }];
  });
  if (!checks.length) throw Error(id + ' 找不到「' + phrase + '」，请核对实际口播和时码。');
  const overLimit = checks.some(c => c.gaps.some(g => g.overLimit));
  return { id, phrase, maxGapMs, overLimit, listeningReview: 'required', checks };
}

const usage = `npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-phrase-gaps.ts 时间线.json 配音段ID 连读短语 字间隔上限毫秒
按配音段 id 查 shots，逐一检查本段匹配的短语。提供 chars[{char,start,end}] 或 words[{char,t,end}]，单位秒。
按本句语气指定上限。只筛查字级时码，仍需连听上下文。超限返回 2，输入错误返回 1。`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--help') console.log(usage);
  else if (args.length !== 4 || !args[3].trim()) { console.error(usage); process.exitCode = 1; }
  else {
    try {
      const [file, id, phrase, limit] = args;
      const result = checkPhraseGaps(JSON.parse(await readFile(file, 'utf8')), id, phrase, Number(limit));
      console.log(JSON.stringify(result, null, 2));
      if (result.overLimit) process.exitCode = 2;
    } catch (e) {
      console.error(e instanceof Error ? e.message : String(e));
      process.exitCode = 1;
    }
  }
}
