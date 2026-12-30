import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { resolveFishPlan } from '../../../../scripts/lib/fish-cast.js';

const name = z.string().trim().min(1);
const voice = z.string().regex(/^[a-f0-9]{32}$/i).toLowerCase();
const digest = z.string().regex(/^[a-f0-9]{64}$/i).toLowerCase();
const row = z.object({
  speaker: name, aliases: z.array(name).optional(), voice, status: z.enum(['candidate', 'adopted']),
  title: name, direction: name, rejectedVoices: z.array(voice).optional(),
});
const reviews = z.object({
  episode: name, baselineSha256: digest.optional(), actualListening: z.literal(true).optional(),
  reviews: z.array(z.object({
    speaker: name, voice, review: name, actualListening: z.literal(true).optional(),
    evidence: z.array(z.object({ id: name, sha256: digest })).nonempty(),
  })),
});
const currentTable = fileURLToPath(new URL('../../../../docs/voice-profiles/arc7-fish-cast.json', import.meta.url));
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const json = async (file: string) => JSON.parse(await readFile(file, 'utf8'));
const names = (r: z.infer<typeof row>) => [r.speaker, ...(r.aliases ?? [])];

export type VoiceCastOptions = {
  plan: string; baseline: string; cast?: string; review?: string; files?: string; requests?: string; trial?: boolean;
};

export async function checkVoiceCast(options: VoiceCastOptions) {
  const { plan, baseline, cast = currentTable, trial = false } = options;
  if (await realpath(baseline) === await realpath(cast)) throw Error('开工音色表须单独留存，不能拿现表与自身比较。');
  const initial = await readFile(baseline), baselineSha256 = sha(initial);
  // Local snapshots can include extra listening notes. Validate speaker aliases and assignments with the Fish planner.
  const old = row.array().parse(JSON.parse(initial.toString('utf8')));
  const now = row.array().parse(await json(cast));
  const raw = await json(plan);
  const { groups, episode, model } = resolveFishPlan(raw, now);
  if (!raw.model || raw.groups.some((g: { voice?: string }) => !g.voice)) throw Error('请用 --check 生成含模型和逐组音色的计划。');
  resolveFishPlan({ episode, groups: [groups[0]] }, old);
  const before = new Map(old.flatMap(r => names(r).map(key => [key, r] as const)));
  const current = new Map(now.flatMap(r => names(r).map(key => [key, r] as const)));
  const byId = new Map(groups.map(group => [group.id, group]));
  const issues: string[] = [], recordings: string[] = [];
  const heard = new Map<string, string>(), reviewed = new Set<string>();
  if (options.review) {
    const records = reviews.parse(await json(options.review));
    if (records.episode !== episode) throw Error('听审记录与本节不符。');
    if (records.baselineSha256 && records.baselineSha256 !== baselineSha256) throw Error('开工音色表与听审记录中的摘要不符。');
    for (const item of records.reviews) {
      const role = current.get(item.speaker);
      if (!role || reviewed.has(role.speaker)) throw Error('听审记录的角色未登记或重复 ' + item.speaker);
      if (item.voice !== role.voice) issues.push(role.speaker + ' 的听审记录用的是另一音色。');
      reviewed.add(role.speaker);
      for (const evidence of item.evidence) {
        if (byId.get(evidence.id)?.speaker !== role.speaker || heard.has(evidence.id)) {
          throw Error(role.speaker + ' 的实听组号重复或归属不符 ' + evidence.id);
        }
        heard.set(evidence.id, evidence.sha256);
      }
    }
  }
  if (trial && !heard.size) issues.push('试录检查需要在听审表列出听过的组号。');

  const unusedChanges: string[] = [];
  const speakers = now.flatMap(role => {
    const { speaker, voice, status } = role;
    const matches = new Set(names(role).map(n => before.get(n)).filter(r => r !== undefined));
    if (matches.size > 1) throw Error(speaker + ' 对应开工表中的多名角色，请核对别名。');
    const [prior] = matches;
    const changed = !!prior && prior.voice !== voice;
    const needsReview = prior?.status !== 'adopted' || changed || status === 'candidate';
    const ids = groups.filter(g => g.speaker === speaker).map(g => g.id);
    if (!ids.length) {
      if (changed || (status === 'adopted' && prior?.status !== 'adopted')) unusedChanges.push(speaker);
      return [];
    }
    if (prior?.rejectedVoices?.includes(voice)) issues.push(speaker + ' 的现音色已在开工表排除。');
    if (needsReview && !reviewed.has(speaker)) issues.push(speaker + '缺少本音色的实听记录。');
    if (!trial && status !== 'adopted') issues.push(speaker + ' 的音色仍是候选。');
    return [{ speaker, baseline: prior?.status ?? 'new', previousVoice: prior?.voice, changed, voice, status,
      groups: ids.length, needsReview, evidence: ids.filter(id => heard.has(id)) }];
  });

  const dir = path.resolve(options.requests ?? path.dirname(plan));
  const files = new Map(Object.entries(options.files ? z.record(name, name).parse(await json(options.files)) : {}));
  for (const id of files.keys()) if (!byId.has(id)) throw Error('录音路径表含未知组号 ' + id);
  const paths = new Set<string>();
  let checked = 0;
  for (const { id, speaker, voice, text } of groups) {
    if (trial && !heard.has(id)) continue;
    let file = files.get(id);
    if (!file) {
      if (/[/\\]/.test(id)) throw Error('请用 --files 指定录音文件 ' + id);
      file = id + '.mp3';
      if (id === 'intro' && !existsSync(path.join(dir, file)) && !existsSync(path.join(dir, file + '.request.json'))) file = '001.mp3';
    }
    const mp3 = path.resolve(dir, file), record = mp3 + '.request.json';
    if (!mp3.endsWith('.mp3') || paths.has(mp3)) throw Error('录音路径无效或重复 ' + id);
    paths.add(mp3);
    recordings.push(mp3, record);
    const label = speaker + ' 第 ' + id + ' 组';
    if (!existsSync(mp3) || !existsSync(record)) {
      issues.push(label + ' 缺少录音或同名请求记录。');
      continue;
    }
    const { endpoint, body } = await json(record);
    if (typeof body?.voice !== 'string' || body.voice.toLowerCase() !== voice) issues.push(label + ' 的实际请求与计划音色不符。');
    if (endpoint !== 'https://openrouter.ai/api/v1/audio/speech' || body?.model !== model ||
        body.input !== text || body.response_format !== 'mp3' || JSON.stringify(body.provider?.only) !== '["fish-audio"]') {
      issues.push(label + ' 的渠道、模型、口播或输出格式与计划不符。');
    }
    const data = await readFile(mp3);
    if (!data.length || (heard.has(id) && heard.get(id) !== sha(data))) issues.push(label + ' 录音为空或与实听文件不符。');
    checked++;
  }
  return { passed: !issues.length, episode, trial, baselineSha256, speakers, checked, recordings, issues, unusedChanges,
    scope: '核计划、实发请求和实听文件摘要。音色是否合适、是否已实听以及使用许可须另核。' };
}

const usage = `npx tsx check-voice-cast.ts voice-plan.json --baseline cast-initial.json [--cast 现表.json] [--review cast-review.json] [--trial] [--requests 录音目录] [--files voice-files.json]
默认核项目音色表及计划同目录下的 组号.mp3 和同名 .request.json。片头兼容 001.mp3。改名组可用 --files 提供组号到录音路径的映射。
听审表格式为 {episode,reviews:[{speaker,voice,review,evidence:[{id,sha256}]}]}。摘要取实际听过的 MP3，可另在顶层填开工表摘要 baselineSha256。
有候选、新角色或换声时，长录前用 --trial 核听审表中的实听组，至少一组，允许候选。全员沿用时仍要实听，可跳过 --trial。冻结前去掉 --trial 核全组。缺听审依据或核对不符返回 2，输入错误返回 1。`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: {
      baseline: { type: 'string' }, cast: { type: 'string' }, review: { type: 'string' }, trial: { type: 'boolean' },
      requests: { type: 'string' }, files: { type: 'string' }, help: { type: 'boolean' },
    } });
    if (values.help) console.log(usage);
    else {
      if (positionals.length !== 1 || !values.baseline) throw Error(usage);
      const { recordings, ...report } = await checkVoiceCast({ ...values, plan: positionals[0], baseline: values.baseline });
      console.log(JSON.stringify(report, null, 2));
      if (!report.passed) process.exitCode = 2;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
