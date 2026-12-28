import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { fishAudioModel, fishAudioVoiceA } from '../../src/server/narration/fish-audio.js';
import { loadIntroContract, validateIntroPlan } from './re0-intro-contract.js';

const name = z.string().trim().min(1);
const voiceId = z.string().regex(/^[0-9a-f]{32}$/i).toLowerCase();
const castSchema = z.array(z.strictObject({
  speaker: name, aliases: z.array(name).optional(), voice: voiceId, title: name, direction: name,
  status: z.enum(['candidate', 'adopted']), rejectedVoices: z.array(voiceId).optional(),
})).nonempty();
const planSchema = z.strictObject({
  episode: name, model: z.literal(fishAudioModel).optional(),
  groups: z.array(z.strictObject({
    id: name, speaker: name, displayText: name,
    text: name.refine(text => Array.from(text).length <= 4000, '单组超出 Fish 单次请求长度，请按意群拆分'),
    voice: voiceId.optional(), shotIds: z.array(name).nonempty().optional(),
  })).nonempty(),
});

export async function loadFishCast() {
  const file = new URL('../../docs/voice-profiles/arc7-fish-cast.json', import.meta.url);
  return JSON.parse(await readFile(file, 'utf8')) as unknown;
}

// One physical speaker may have several spellings, but a voice must have exactly one owner.
type PlanOptions = { episode?: string; policyFile?: string; draft?: boolean; requireAdopted?: boolean };

export function resolveFishPlan(source: unknown, cast: unknown, options: PlanOptions = {}) {
  const speakers = new Map<string, z.infer<typeof castSchema>[number]>();
  const owners = new Map<string, string>();
  for (const row of castSchema.parse(cast)) {
    if (row.rejectedVoices?.includes(row.voice)) throw Error(`${row.speaker} 不能复用已排除的 Fish 音色`);
    const owner = owners.get(row.voice);
    if (owner) throw Error(`${owner} 与 ${row.speaker} 共用 Fish 音色`);
    owners.set(row.voice, row.speaker);
    for (const key of [row.speaker, ...(row.aliases ?? [])]) {
      if (speakers.has(key)) throw Error(`重复的说话人或别名：${key}`);
      speakers.set(key, row);
    }
  }
  if (owners.get(fishAudioVoiceA) !== '旁白') throw Error('片头与旁白须使用 fish温柔女声');
  const plan = planSchema.parse(source);
  if (options.episode !== undefined && options.episode !== plan.episode) throw Error('配音计划与本节不符');
  if (plan.groups[0].id !== 'intro') throw Error('首组须为 intro');
  const ids = new Set<string>();
  const groups = plan.groups.map(group => {
    if (ids.has(group.id)) throw Error(`重复的配音组：${group.id}`);
    ids.add(group.id);
    const row = speakers.get(group.speaker);
    if (!row) throw Error(`${group.id} 未登记 Fish 音色：${group.speaker}`);
    if (group.id === 'intro' && row.speaker !== '旁白') throw Error('片头只能使用旁白音色');
    if (group.voice && group.voice !== row.voice) throw Error(`${group.id} 与 ${row.speaker} 的 Fish 音色不符`);
    if (options.requireAdopted && row.status !== 'adopted') throw Error(`${row.speaker} 的候选音色须先实听定稿`);
    return { ...group, speaker: row.speaker, voice: row.voice };
  });
  return { episode: plan.episode, model: fishAudioModel, groups };
}

export async function readFishPlan(file: string, options: PlanOptions = {}) {
  const [source, cast, policy] = await Promise.all([
    readFile(file, 'utf8'), loadFishCast(), loadIntroContract(options.policyFile),
  ]);
  const data = JSON.parse(source);
  const plan = resolveFishPlan(data, cast, options);
  if (!options.draft && (!data.model || data.groups.some((g: { voice?: string }) => !g.voice))) {
    throw Error('请先用 --check 生成含模型和逐组音色的 voice-plan.json');
  }
  validateIntroPlan(plan, policy);
  return plan;
}
