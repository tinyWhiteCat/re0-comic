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
  speakerChecks: z.array(z.strictObject({ groupIds: z.array(name).nonempty(), speaker: name })).nonempty().optional(),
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

type PlanOptions = { episode?: string; policyFile?: string; draft?: boolean; requireAdopted?: boolean };

// Only recognize standalone casting cues in a leading direction. Dialogue and
// instructions such as “对八岁小男孩说” do not identify the speaker.
function childDirection(text: string) {
  const direction = /^\[([^\]\n]+)\]/u.exec(text)?.[1];
  return direction?.split(/[，,、]/u).some(part =>
    /^(?:童声|(?:动画片)?(?:[一二三四五六七八九十两\d]+岁|年幼的?|清亮稚嫩的)?小[男女]孩(?:的童声)?)$/u.test(part.trim()));
}

export function resolveFishPlan(source: unknown, cast: unknown, options: PlanOptions = {}) {
  // A shared voice can be approved for one speaker and rejected for another.
  const speakers = new Map<string, z.infer<typeof castSchema>[number]>();
  for (const row of castSchema.parse(cast)) {
    if (row.rejectedVoices?.includes(row.voice)) throw Error(`${row.speaker} 不能复用已排除的 Fish 音色`);
    for (const key of [row.speaker, ...(row.aliases ?? [])]) {
      if (speakers.has(key)) throw Error(`重复的说话人或别名：${key}`);
      speakers.set(key, row);
    }
  }
  const narrator = speakers.get('旁白');
  if (narrator?.speaker !== '旁白' || narrator.voice !== fishAudioVoiceA) throw Error('片头与旁白须使用 fish温柔女声');
  const plan = planSchema.parse(source);
  if (options.episode !== undefined && options.episode !== plan.episode) throw Error('配音计划与本节不符');
  if (plan.groups[0].id !== 'intro') throw Error('首组须为 intro');
  const expected = new Map<string, string>();
  for (const check of plan.speakerChecks ?? []) {
    const role = speakers.get(check.speaker);
    if (!role) throw Error(`分镜指定的说话人未登记 Fish 音色：${check.speaker}`);
    for (const id of check.groupIds) {
      if (id === 'intro') throw Error('speakerChecks 只核正文，片头按片头合同检查');
      if (expected.has(id)) throw Error(`speakerChecks 重复指定配音组 ${id}`);
      expected.set(id, role.speaker);
    }
  }
  const ids = new Set<string>();
  const groups = plan.groups.map(group => {
    if (ids.has(group.id)) throw Error(`重复的配音组：${group.id}`);
    ids.add(group.id);
    const row = speakers.get(group.speaker);
    if (!row) throw Error(`${group.id} 未登记 Fish 音色：${group.speaker}`);
    if (group.id === 'intro' && row.speaker !== '旁白') throw Error('片头只能使用旁白音色');
    const required = expected.get(group.id);
    if (required && row.speaker !== required) {
      throw Error(`${group.id} 分镜指定「${required}」发声，配音计划却写了「${row.speaker}」，请核对 speaker`);
    }
    const child = speakers.get('幼年' + row.speaker.replace(/^常态/u, ''));
    // Some frozen plans used the generic speaker name with the correct child voice.
    const legacyChild = child && group.voice === row.voice && row.voice === child.voice && !row.speaker.startsWith('常态');
    if (row !== narrator && child && child !== row && !legacyChild && childDirection(group.text)) {
      throw Error(`${group.id} 的表演提示写了童声，当前角色为「${row.speaker}」。请核对发声者的形态，幼年时将 speaker 填为「${child.speaker}」`);
    }
    if (group.voice && group.voice !== row.voice) throw Error(`${group.id} 与 ${row.speaker} 的 Fish 音色不符`);
    if (options.requireAdopted && row.status !== 'adopted') throw Error(`${row.speaker} 的候选音色须先实听定稿`);
    return { ...group, speaker: row.speaker, voice: row.voice };
  });
  for (const id of expected.keys()) if (!ids.has(id)) throw Error(`speakerChecks 指向不存在的配音组 ${id}`);
  const { speakerChecks } = plan;
  return { episode: plan.episode, model: fishAudioModel, groups, ...(speakerChecks && { speakerChecks }) };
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
