import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const text = z.string().regex(/\S/).regex(/^[^\t\r\n]+$/);
const timelineSchema = z.object({
  fps: z.number().positive(),
  frames: z.int().positive(),
  shots: z.array(z.object({
    id: text, frame: z.int().nonnegative(), count: z.int().positive(),
    cues: z.array(z.object({
      start: z.number().nonnegative(), end: z.number().positive(), zh: text, en: text,
    })),
  })).nonempty(),
});

// A subtitle gap measures blank display frames. Speech onset and release require audio evidence.
export function checkCueTiming(timeline: unknown, tsv: string) {
  const gaps: Array<{ id: string; afterCue: number; exitFrame: number; nextFrame: number; gapFrames: number }> = [];
  const issues: string[] = [];
  const parsed = timelineSchema.safeParse(timeline);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) issues.push(`timeline.${issue.path.join('.')}: ${issue.message}`);
    return { passed: false, checked: 0, issues, gaps };
  }
  const { fps, frames, shots } = parsed.data;
  const rows = tsv.replace(/^\uFEFF/, '').replace(/\r?\n$/, '').split(/\r?\n/);
  const columns = ['镜号', '首显帧', '退场帧', '中文', '英文'];
  const seen = new Set<string>();
  let checked = 0;
  let lastExit = 0;
  for (const { id, frame, count, cues } of shots) {
    if (seen.has(id)) issues.push(`镜号 ${id} 重复。`);
    seen.add(id);
    if (frame + count > frames) issues.push(`镜头 ${id} 超出全片范围。`);
    for (const [index, cue] of cues.entries()) {
      const scope = `镜头 ${id} 第 ${index + 1} 条（TSV 第 ${++checked} 行）`;
      const start = frame + Math.round(cue.start * fps);
      const end = frame + Math.round(cue.end * fps);
      if (end <= start || end > frame + count) issues.push(`${scope} 的字幕区间为空、倒置或越界。`);
      if (start < lastExit) issues.push(`${scope} 与前条重叠或顺序错误。`);
      else if (index > 0) {
        gaps.push({ id, afterCue: index, exitFrame: lastExit, nextFrame: start, gapFrames: start - lastExit });
      }
      lastExit = end;
      const row = rows[checked - 1]?.split('\t');
      if (row?.length !== columns.length) {
        issues.push(`${scope} 缺行或列数不等于五。`);
        continue;
      }
      const expected = [id, String(start), String(end), cue.zh, cue.en];
      const mismatches = columns.filter((_, i) => row[i] !== expected[i]);
      if (mismatches.length) issues.push(`${scope}与时间线不符，核对${mismatches.join('、')}。`);
    }
  }
  if (!checked) issues.push('时间线没有可核对的字幕。');
  if (rows.length !== checked) issues.push(`TSV 共 ${rows.length} 行，时间线共 ${checked} 条。`);
  return { passed: issues.length === 0, checked, issues, gaps };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const paths = process.argv.slice(2);
  const usage = `npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-cue-timing.ts timeline.json cues.tsv
timeline.json 中 shots[].cues[] 的 start、end 用配音段内秒数。
cues.tsv 无表头，依次为段号、全片首显帧、全片退场帧、中文、英文。退场帧不显示。
gaps 只统计字幕留白帧，不能据此认定语音停顿。`;
  try {
    if (paths.length === 1 && paths[0] === '--help') console.log(usage);
    else {
      if (paths.length !== 2) throw Error(usage);
      const files = await Promise.all(paths.map(file => readFile(file)));
      const inputs = files.map((bytes, i) => ({ file: paths[i], sha256: createHash('sha256').update(bytes).digest('hex') }));
      const report = checkCueTiming(JSON.parse(files[0].toString('utf8')), files[1].toString('utf8'));
      console.log(JSON.stringify({ inputs, ...report }, null, 2));
      if (!report.passed) process.exitCode = 2;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
