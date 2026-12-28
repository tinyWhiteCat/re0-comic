import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const time = z.number().nonnegative();
const text = z.string().trim().min(1);
const timing = z.object({
  chars: z.array(z.object({ at: time })).nonempty(),
  release: time.optional(),
});
const timeline = z.object({
  shots: z.array(z.object({ id: text, cues: z.array(timing.extend({ zh: text })) })).nonempty(),
});
const storyboard = z.object({
  story: z.array(z.object({
    id: text, page: z.int().positive().optional(),
    cues: z.array(z.object({ zh: text, spoken: text })),
  })).nonempty(),
});

const ms = (seconds: number) => Math.round(seconds * 1000);
const digits = (value: number, width = 2) => String(value).padStart(width, '0');
const stamp = (value: number) =>
  `${digits(Math.floor(value / 60000))}:${digits(Math.floor(value / 1000) % 60)}.${digits(value % 1000, 3)}`;

// Character timestamps are onsets. Neither the last onset nor the subtitle end is a release.
export function formatSpeechTiming(cue: z.input<typeof timing>): string {
  const { chars, release } = timing.parse(cue);
  if (chars.some((c, i) => i > 0 && c.at < chars[i - 1].at)) throw Error('字级起音倒序。');
  const first = ms(chars[0].at), last = ms(chars.at(-1)!.at);
  if (release !== undefined) {
    if (ms(release) <= last) throw Error('按毫秒显示时，收音必须晚于末字起音。');
    return `${stamp(first)} – ${stamp(ms(release))}`;
  }
  return first === last ? `起音 ${stamp(first)}` : `首字起音 ${stamp(first)} / 末字起音 ${stamp(last)}`;
}

const normalized = (value: string) => value.replace(/\s/g, '').replace(/[–—]/g, '-').replace(/／/g, '/');

export function checkSpeechTiming(source: unknown, published: unknown) {
  const { shots } = timeline.parse(source);
  const { story } = storyboard.parse(published);
  if (shots.length !== story.length) throw Error('时间表与发布稿镜数不符。');
  const issues = [];
  let checked = 0, previous = 0;
  for (const [i, shot] of shots.entries()) {
    const row = story[i];
    if (row.id !== shot.id || row.cues.length !== shot.cues.length) {
      throw Error(`第 ${shot.id} 镜的镜序或分句数与发布稿不符。`);
    }
    for (const [j, cue] of shot.cues.entries()) {
      const { spoken, zh } = row.cues[j];
      const where = `第 ${shot.id} 镜第 ${j + 1} 句`;
      if (zh !== cue.zh) throw Error(where + '中文与时间表不符。');
      if (cue.chars[0].at < previous) throw Error(where + '起音早于上一句末字起音。');
      previous = cue.chars.at(-1)!.at;
      let expected: string;
      try {
        expected = formatSpeechTiming(cue);
      } catch (error) {
        throw Error(where + (error instanceof Error ? error.message : String(error)));
      }
      checked++;
      if (normalized(spoken) === normalized(expected)) continue;
      // A measured release may be available even when the layout only lists onsets.
      if (cue.release !== undefined && normalized(spoken) === normalized(formatSpeechTiming({ chars: cue.chars }))) continue;
      issues.push({ shot: row.id, page: row.page, cue: j + 1, zh, spoken, expected });
    }
  }
  if (!checked) throw Error('没有可核对的口播分句。');
  return {
    passed: !issues.length, checked, issues,
    scope: '只核对排版用的口播栏与字级起音、实测收音。末字起音不能当收音。录音和 PDF 另查。',
  };
}

const usage = `npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-speech-timing.ts speech-timing.json shots.json
按镜序、分句顺序和中文核对 shots[].{id,cues:[{zh,chars:[{at}],release?}]} 与 story[].{id,cues:[{zh,spoken}]}。
at 是字级起音，release 是实测收音，两者都用全片秒数。排版前可调用 formatSpeechTiming(cue) 生成 spoken。
仅有起音时写「起音 07:06.126」或「首字起音 00:00.580 / 末字起音 00:02.920」。有收音才可写「00:00.580 – 00:03.000」。
口播栏不符返回 2，输入不适用返回 1。只读，不核音频或 PDF。`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--help')) console.log(usage);
  else try {
    if (args.length !== 2) throw Error(usage);
    const read = async (file: string) => JSON.parse(await readFile(file, 'utf8'));
    const report = checkSpeechTiming(await read(args[0]), await read(args[1]));
    console.log(JSON.stringify(report, null, 2));
    if (!report.passed) process.exitCode = 2;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
