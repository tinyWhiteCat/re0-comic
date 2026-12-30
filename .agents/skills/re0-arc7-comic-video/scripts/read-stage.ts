import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

type Route = {
  defaults: string[];
  docs: Array<[string, string[]]>;
  style?: { rows: string[]; sections: string[] };
};

const commonRepairTopics = ['变更影响', '证据复用与交接'] as const;
const deliveryChannels = { wormhole: '上传与核验', gmail: '仅素材邮件' } as const;
// A prior delivery read may have been limited to one channel. Only these rules
// are guaranteed to have been read in every mode, including a partial handoff.
const deliveryBase: Route = {
  defaults: ['素材范围', '交付'],
  docs: [['delivery-and-publishing.md', ['交付范围与取件']]],
};
function deliveryRoute(procedures: string[]): Route {
  return {
    ...deliveryBase,
    docs: [...deliveryBase.docs, ['delivery-and-publishing.md', [...procedures, '完成交付']]],
  };
}

const voiceDefaults = ['声线', '定音', '人声处理', '读音', '片头', '补录'];

export const routes: Record<string, Route> = {
  plan: {
    defaults: ['图稿与故事', '出图前', '审稿', '配乐音效'],
    docs: [
      ['source-fidelity.md', ['本节只建立一次的资料', '共享素材与逐镜状态', '每镜五项信息', '两次检查，各有范围']],
      ['execution.md', ['阶段依赖', '场景设计', '生成前先固定约束', '外部模型与成片来源']],
    ],
    style: { rows: ['自然解说与情绪衔接'], sections: ['解说：原因接动作，冲突带情绪'] },
  },
  storyboard: {
    defaults: ['图稿与故事', '出图前', '审稿', '运镜与视频', '字幕'],
    docs: [
      ['source-fidelity.md', ['共享素材与逐镜状态', '结构检查工具']],
      ['execution.md', ['阶段依赖', '生成前先固定约束', '生成提示词']],
      ['quality-checklist.md', ['分镜']],
    ],
    style: { rows: ['日常/回忆彩图', '对话/人物关系彩图', '动作/冲击彩图'], sections: ['彩图：动画插画质感与可读的动作'] },
  },
  voice: {
    defaults: voiceDefaults,
    docs: [
      ['quality-checklist.md', ['配音']],
      ['delivery-and-publishing.md', ['短样交付']],
    ],
    style: { rows: ['角色声线', '已确认RE0连读'], sections: [] },
  },
  alignment: {
    defaults: ['字幕', '读音', '动作间隔'],
    docs: [['quality-checklist.md', ['对齐']]],
  },
  visuals: {
    defaults: ['运镜与视频', '字幕', '片头', '片尾'],
    docs: [
      ['quality-checklist.md', ['画面与动效']],
      ['execution.md', ['外部模型与成片来源']],
    ],
    style: { rows: [], sections: ['运镜、字幕与片头片尾', '片尾放置与抽查'] },
  },
  sound: {
    defaults: ['配乐音效', '人声处理'],
    docs: [
      ['execution.md', ['声音时间线']],
      ['quality-checklist.md', ['音效选材与混音', '分轨与成片听审']],
      ['delivery-and-publishing.md', ['短样交付']],
    ],
    style: { rows: ['角色声线'], sections: ['场景配乐'] },
  },
  render: {
    defaults: ['运镜与视频', '字幕', '片头', '片尾', '人声处理'],
    docs: [['quality-checklist.md', ['渲染前核对', '分段编码后、合片前', '成片终检', '分轨与成片听审']]],
  },
  review: {
    defaults: ['运镜与视频', '字幕', '片头', '片尾', '人声处理'],
    docs: [
      ['quality-checklist.md', ['成片终检', '分轨与成片听审', '交片前连看']],
      ['execution.md', ['证据复用与交接']],
    ],
  },
  covers: {
    defaults: ['素材范围', '封面', '封面节号', 'B站文案'],
    docs: [['production-defaults.md', ['B站发布文案']], ['quality-checklist.md', ['封面与简介']]],
    style: { rows: ['封面与标题'], sections: ['封面与标题：人物冲突与悬念'] },
  },
  package: {
    defaults: [...deliveryBase.defaults, '封面', '封面节号', 'B站文案'],
    docs: [
      ...deliveryBase.docs,
      ['delivery-and-publishing.md', ['打包']],
      ['quality-checklist.md', ['打包与交付']],
    ],
  },
  delivery: deliveryRoute(['短样交付', ...Object.values(deliveryChannels)]),
};

// The stage and role named "sound" share the same repair scope.
const repairTopics: Record<string, string[]> = {
  '有限语音返修': ['voice'],
  '画面返修': ['plan', 'storyboard', 'visuals', 'render', 'review', 'source', 'continuity', 'boards', 'hands-props', 'motion', 'cut-review'],
  '声画接点返修': ['alignment', 'visuals', 'sound', 'render', 'review', 'timing', 'motion', 'cut-review'],
  '成片画面返修': ['visuals', 'render', 'review', 'motion', 'cut-review'],
  '声音与时序返修': ['voice', 'alignment', 'sound', 'render', 'review', 'timing', 'cut-review'],
  '发布与重传': ['covers', 'package', 'delivery', 'cover', 'cover-review', 'release'],
};

function repairSections(stage: string) {
  const specific = Object.keys(repairTopics).filter(topic => repairTopics[topic]!.includes(stage));
  return [commonRepairTopics[0], ...specific, commonRepairTopics[1]];
}

function defaultRows(route: Route, stage: string, repair: boolean) {
  return repair && stage === 'sound' && !route.defaults.includes('补录')
    ? [...route.defaults, '补录'] : route.defaults;
}

export const risks: Record<string, [file: string, topic: string]> = {
  scene: ['execution.md', '按需场景构建'],
  highlight: ['execution.md', '角色高光'],
  space: ['confirmed-cases.md', '家具背后与观察视线'],
  props: ['confirmed-cases.md', '刀、鞭与佩戴状态'],
  references: ['source-fidelity.md', '核对出图参考'],
  body: ['confirmed-cases.md', '身体受限与整体比例'],
  fall: ['confirmed-cases.md', '高处扑击与动作方向'],
  bandage: ['subaru-left-hand-bandage.md', '昴左手三指伤的统一画法'],
  continuity: ['production-lessons.md', '跨镜道具与场景连续性'],
  cast: ['production-lessons.md', '按角色核出场图'],
  parallel: ['execution.md', '长分镜的分段制作'],
  action: ['production-lessons.md', '连续动作与人物轮廓'],
  hands: ['production-lessons.md', '手势与持物画法'],
  face: ['production-lessons.md', '同机位的人物反应'],
  timing: ['production-pipeline.md', '跨镜起手与接触'],
  motion: ['production-pipeline.md', '单镜运镜试渲'],
  'image-quality': ['production-lessons.md', '画面模糊与压缩块'],
  titles: ['production-pipeline.md', '片头片尾图层核对'],
  effects: ['production-lessons.md', '局部动效短样'],
  frames: ['production-pipeline.md', '成片抽帧'],
  locked: ['production-pipeline.md', '固定机位的局部动作'],
  seams: ['production-lessons.md', '镜头接缝与旁白衔接'],
  retakes: ['production-pipeline.md', '补录后的口播时码'],
  illustration: ['production-lessons.md', '宣传海报与分镜插画'],
  cover: ['production-lessons.md', '封面悬念与整套题字'],
  transfer: ['delivery-and-publishing.md', '取件失败时'],
};

// These topics are already present as Markdown subsections of the parent.
const includedRisks = {
  action: ['hands', 'face'],
  continuity: ['cast'],
};

function riskLesson(...keys: string[]): Route {
  const docs: Route['docs'] = keys.map(key => {
    const [file, topic] = risks[key]!;
    return [file, [topic]];
  });
  return { defaults: [], docs };
}

const lessons: Record<string, Route> = {
  continuity: riskLesson('continuity'),
  action: { ...riskLesson('action', 'effects'), defaults: ['动作间隔'] },
  motion: { defaults: [], docs: [['production-lessons.md', ['运镜与表情']]] },
  'image-quality': riskLesson('image-quality'),
  effects: riskLesson('effects'),
  pronunciation: { defaults: ['读音', '补录'], docs: [['execution.md', ['有限语音返修']]] },
  sound: { defaults: [], docs: [['production-lessons.md', ['环境声与关键动作的瞬态']]] },
  outro: { defaults: ['片尾'], docs: [['style-reference.md', ['片尾放置与抽查']]] },
  covers: { ...riskLesson('cover'), defaults: ['封面', '封面节号'] },
};

const roles: Record<string, { heading: string; defaults: string[] }> = {
  source: { heading: '原著核对', defaults: ['图稿与故事'] },
  continuity: { heading: '人物与场景', defaults: ['图稿与故事'] },
  dialogue: { heading: '口播改写', defaults: ['读音', '片头', '字幕'] },
  boards: { heading: '分镜绘制', defaults: ['图稿与故事', '出图前', '审稿', '字幕'] },
  'hands-props': { heading: '手势与持物', defaults: ['图稿与故事', '字幕'] },
  timing: { heading: '动作与实音', defaults: ['字幕', '读音', '运镜与视频', '动作间隔'] },
  motion: { heading: '运镜', defaults: ['运镜与视频', '字幕', '片头', '片尾'] },
  sound: { heading: '配音与混音', defaults: [...voiceDefaults, '配乐音效'] },
  'cut-review': { heading: '成片复核', defaults: ['运镜与视频', '字幕', '片头', '片尾', '人声处理'] },
  cover: { heading: '封面制作', defaults: ['封面', '封面节号'] },
  'cover-review': { heading: '封面复核', defaults: ['封面', '封面节号'] },
  release: { heading: '发布素材核对', defaults: [...deliveryBase.defaults, '封面', '封面节号', 'B站文案'] },
};

export function section(text: string, heading: string, includeSubsections = true) {
  const lines = text.split('\n');
  let start = -1, end = lines.length, depth = 0, fenced = false;
  for (const [i, line] of lines.entries()) {
    if (line.startsWith('```')) fenced = !fenced;
    if (fenced) continue;
    const match = /^(#{1,6}) (.+)$/.exec(line);
    if (!match) continue;
    const level = match[1]!.length;
    if (match[2] === heading) {
      if (start !== -1) throw Error(`Duplicate section: ${heading}`);
      start = i;
      depth = level;
    } else if (start !== -1 && end === lines.length && (!includeSubsections || level <= depth)) {
      end = i;
    }
  }
  if (start === -1) throw Error(`Missing section: ${heading}`);
  return lines.slice(start, end).join('\n').trim();
}

export function tableRows(text: string, wanted: string[]) {
  const lines = text.split('\n'), rows = new Map<string, string>();
  const keys = new Set(wanted);
  for (const line of lines) {
    if (!line.startsWith('|')) continue;
    const key = line.split('|')[1]!.trim();
    if (!keys.has(key)) continue;
    if (rows.has(key)) throw Error(`Duplicate table row: ${key}`);
    rows.set(key, line);
  }
  for (const key of keys) if (!rows.has(key)) throw Error(`Missing table row: ${key}`);
  return ['| 项目 | 规则或参考 |', '| --- | --- |', ...Array.from(keys, k => rows.get(k)!)].join('\n');
}

export type ContextOptions = {
  risks?: string[];
  repair?: boolean;
  after?: string[];
  channel?: string;
};

export async function buildContext(stage: string, options: ContextOptions = {}) {
  if (!Object.hasOwn(routes, stage)) throw Error(`Unknown stage: ${stage}`);
  if (options.channel !== undefined) {
    if (stage !== 'delivery') throw Error('--channel is only available for the delivery stage');
    if (!Object.hasOwn(deliveryChannels, options.channel)) {
      throw Error(`Unknown delivery channel: ${options.channel}. Choose wormhole or gmail.`);
    }
    const procedure = deliveryChannels[options.channel as keyof typeof deliveryChannels];
    return buildSelection(stage, deliveryRoute([procedure]), options);
  }
  return buildSelection(stage, routes[stage]!, options);
}

export async function buildLesson(topic: string) {
  if (!Object.hasOwn(lessons, topic)) throw Error(`Unknown lesson: ${topic}`);
  return buildSelection(topic, lessons[topic]!, { mode: 'lesson' });
}

export async function buildRole(role: string, options: { risks?: string[]; repair?: boolean } = {}) {
  if (!Object.hasOwn(roles, role)) throw Error(`Unknown role: ${role}`);
  const spec = roles[role]!;
  return buildSelection(
    role,
    { defaults: spec.defaults, docs: [['agent-work.md', ['任务交接', spec.heading]]] },
    { ...options, mode: 'role' },
  );
}

async function buildSelection(
  stage: string,
  route: Route,
  options: ContextOptions & { mode?: 'lesson' | 'role' | 'risk' },
) {
  const selectedRisks = new Set(options.risks);
  for (const risk of selectedRisks) if (!Object.hasOwn(risks, risk)) throw Error(`Unknown risk: ${risk}`);
  for (const [parent, children] of Object.entries(includedRisks)) {
    if (!selectedRisks.has(parent)) continue;
    for (const child of children) selectedRisks.delete(child);
  }

  const afterStages = [...new Set(options.after)];
  const seenDefaults = new Set<string>();
  const seenChunks = new Set<string>();
  const seenStyleRows = new Set<string>();
  for (const entry of afterStages) {
    // A standalone "repair" only confirms the shared guidance, not a particular stage.
    if (entry === 'repair') {
      for (const topic of commonRepairTopics) seenChunks.add(`execution.md::${topic}`);
      continue;
    }
    const prev = entry.replace(/\+repair$/, '');
    const repaired = prev !== entry;
    if (!Object.hasOwn(routes, prev)) throw Error(`Unknown previous stage in --after: ${entry}`);
    const prevRoute = prev === 'delivery' ? deliveryBase : routes[prev]!;
    for (const d of defaultRows(prevRoute, prev, repaired)) seenDefaults.add(d);
    if (repaired) for (const topic of repairSections(prev)) seenChunks.add(`execution.md::${topic}`);
    for (const [file, topics] of prevRoute.docs) {
      for (const topic of topics) seenChunks.add(`${file}::${topic}`);
    }
    if (prevRoute.style) {
      for (const row of prevRoute.style.rows) seenStyleRows.add(row);
      for (const topic of prevRoute.style.sections) seenChunks.add(`style-reference.md::${topic}`);
    }
  }

  const cache = new Map<string, Promise<string>>();
  const load = (name: string) => {
    if (!cache.has(name)) cache.set(name, readFile(path.join(root, 'references', name), 'utf8'));
    return cache.get(name)!;
  };
  const chunks: Array<{ file: string; topic: string; text: string }> = [];
  const skipped = new Set<string>();
  const add = (file: string, topic: string, text: string) => {
    if (seenChunks.has(`${file}::${topic}`)) {
      skipped.add(`${file}#${topic}`);
      return;
    }
    if (!chunks.some(c => c.file === file && c.topic === topic)) chunks.push({ file, topic, text });
  };

  const remainingRows = (file: string, rows: string[], seen: Set<string>) => rows.filter(item => {
    if (!seen.has(item)) return true;
    skipped.add(`${file} · 表格行「${item}」`);
    return false;
  });
  const defaults = defaultRows(route, stage, !!options.repair);
  const pendingDefaults = remainingRows('production-defaults.md', defaults, seenDefaults);
  if (pendingDefaults.length) {
    const label = options.mode === 'lesson' ? '适用规格' : options.mode === 'role' ? '本岗规格' : '本阶段规格';
    add('production-defaults.md', label, tableRows(await load('production-defaults.md'), pendingDefaults));
  }

  for (const [file, topics] of route.docs) {
    for (const topic of topics) {
      const includeSubsections = !(options.channel && topic === '完成交付');
      add(file, topic, section(await load(file), topic, includeSubsections));
    }
  }
  if (route.style) {
    const text = await load('style-reference.md');
    const pendingRows = remainingRows('style-reference.md', route.style.rows, seenStyleRows);
    if (pendingRows.length) {
      chunks.push({
        file: 'style-reference.md',
        topic: '参考来源与确认边界',
        text: tableRows(text, pendingRows),
      });
    }
    for (const topic of route.style.sections) add('style-reference.md', topic, section(text, topic));
  }
  for (const risk of selectedRisks) {
    const [file, topic] = risks[risk]!;
    const text = await load(file);
    // Before recording there is no cut list or camera manifest. Keep the full
    // reference for standalone requests and work on an existing video.
    if (risk === 'image-quality' && ['plan', 'storyboard', 'boards'].includes(stage)) {
      add(file, '单幅试裁', section(text, '单幅试裁'));
      if (stage !== 'plan') add(file, '分镜原图验收', section(text, '分镜原图验收'));
      continue;
    }
    if (file === 'confirmed-cases.md') add(file, '版本与依据', section(text, '版本与依据'));
    // Dialogue writers need the rewrite examples. Only the full guide includes editing and timing.
    const dialogueOnly = risk === 'seams' && options.mode === 'role' && stage === 'dialogue';
    add(file, topic, section(text, topic, !dialogueOnly));
  }
  if (options.repair) {
    const execution = await load('execution.md');
    for (const topic of repairSections(stage)) {
      add('execution.md', topic, section(execution, topic));
    }
  }
  const heading = { stage: '当前阶段', lesson: '制作心得', role: '制作分工', risk: '风险说明' }[options.mode ?? 'stage'];
  const scope = options.mode === 'risk' ? [...selectedRisks].join(', ') : stage;
  const selection = options.channel ? `${scope} / ${options.channel}` : scope;
  const skipNotice = skipped.size
    ? `已跳过前序阶段（${afterStages.join(', ')}）的基础规格行或章节，共 ${skipped.size} 项。明细见 --stats。\n\n`
    : '';
  const body = chunks.map((c, i) => chunks[i - 1]?.file === c.file ? c.text :
    `摘自 references/${c.file}\n\n${c.text}`).join('\n\n')
    || '本次没有新增规则。按已读要求检查当前版本，阅读记录不代表验收通过。';
  const text = `# ${heading}：${selection}\n\n命令在仓库根目录运行。来源路径相对于本技能目录，摘录内的链接和锚点以对应源文件为准。\n\n${skipNotice}${body}`;
  return {
    stage: scope,
    ...(options.channel ? { channel: options.channel } : {}),
    bytes: Buffer.byteLength(text),
    text,
    skipped: [...skipped],
    sections: chunks.map(({ file, topic, text: chunkText }) => ({
      file,
      topic,
      bytes: Buffer.byteLength(chunkText),
    })),
  };
}

function parseReadFlags(args: string[], stageOptions: boolean) {
  const selectedRisks: string[] = [];
  const after: string[] = [];
  let channel: string | undefined;
  let repair = false;
  let stats = false;
  while (args.length) {
    const a = args.shift()!;
    if (a === '--risk' && args[0] && !args[0].startsWith('--')) {
      selectedRisks.push(args.shift()!);
    } else if (stageOptions && a === '--after' && args[0] && !args[0].startsWith('--')) {
      const stages = args.shift()!.split(',').map(s => s.trim());
      if (stages.includes('')) return { error: 'Empty stage in --after', selectedRisks, after, channel, repair, stats };
      after.push(...stages);
    } else if (stageOptions && a === '--channel' && channel === undefined && args[0] && !args[0].startsWith('--')) {
      channel = args.shift();
    } else if (a === '--repair') {
      repair = true;
    } else if (a === '--stats') {
      stats = true;
    } else {
      return { error: `Invalid argument: ${a}`, selectedRisks, after, channel, repair, stats };
    }
  }
  return { error: '', selectedRisks, after, channel, repair, stats };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), stage = args.shift();
  const show = (result: Awaited<ReturnType<typeof buildSelection>>, stats: boolean, key: 'stage' | 'lesson' | 'role' | 'risk' = 'stage') => {
    const payload: Record<string, unknown> = { [key]: result.stage, bytes: result.bytes, sections: result.sections };
    // Older consumers read the lesson name from the stage field.
    if (key === 'lesson') payload.stage = result.stage;
    if (result.channel) payload.channel = result.channel;
    if (result.skipped.length) payload.skipped = result.skipped;
    console.log(stats ? JSON.stringify(payload, null, 2) : result.text);
  };
  const fail = (error: unknown) => { console.error(String(error)); process.exitCode = 1; };
  if (stage === '--lesson') {
    const [topic, flag, ...extra] = args;
    if (!topic || (flag && flag !== '--stats') || extra.length) fail(Error('Use --lesson TOPIC [--stats]'));
    else buildLesson(topic).then(result => show(result, flag === '--stats', 'lesson')).catch(fail);
  } else if (stage === '--role') {
    const role = args.shift();
    if (!role || role.startsWith('--')) {
      fail(Error('Use --role ROLE [--risk TOPIC]... [--repair] [--stats]'));
    } else {
      const parsed = parseReadFlags(args, false);
      if (parsed.error) fail(Error(`Use --role ROLE [--risk TOPIC]... [--repair] [--stats] (${parsed.error})`));
      else buildRole(role, { risks: parsed.selectedRisks, repair: parsed.repair }).then(result => show(result, parsed.stats, 'role')).catch(fail);
    }
  } else if (stage === '--risk') {
    const parsed = parseReadFlags([stage, ...args], false);
    if (parsed.error || parsed.repair) fail(Error('Use --risk TOPIC [--risk TOPIC]... [--stats]'));
    else buildSelection('', { defaults: [], docs: [] }, { risks: parsed.selectedRisks, mode: 'risk' })
      .then(result => show(result, parsed.stats, 'risk')).catch(fail);
  } else if (!stage || stage === '--help') {
    console.log(
      `Usage: read-stage.ts STAGE [--after PREV[,PREV...]] [--risk TOPIC]... [--repair] [--stats]\n` +
      `       read-stage.ts delivery --channel wormhole|gmail [--after PREV[,PREV...]] [--risk TOPIC]... [--repair] [--stats]\n` +
      `       read-stage.ts --risk TOPIC [--risk TOPIC]... [--stats]\n` +
      `       read-stage.ts --lesson TOPIC [--stats]\n` +
      `       read-stage.ts --role ROLE [--risk TOPIC]... [--repair] [--stats]\n` +
      `Lessons: ${Object.keys(lessons).join(', ')}\n` +
      `Roles: ${Object.keys(roles).join(', ')}\n` +
      `Stages: ${Object.keys(routes).join(', ')}\n` +
      `Risk topics: ${Object.keys(risks).join(', ')}\n` +
      `Run from the repository root with npx tsx .agents/skills/re0-arc7-comic-video/scripts/read-stage.ts.\n` +
      `Source paths are relative to this skill. Links inside excerpts are relative to the cited source files.\n` +
      `--after accepts previously read stages. Use visuals+repair for a stage read with --repair, or repair for shared guidance only.\n` +
      `Explicit risks and delivery channel steps are retained.\n` +
      Object.entries(includedRisks).map(([parent, children]) =>
        `--risk ${parent} includes ${children.map(key => '--risk ' + key).join(' and ')}.\n`).join('') +
      `--risk image-quality shows trial crops for plan, adds submission checks for storyboard and --role boards, and otherwise includes video checks.\n` +
      `--stats lists selected sections, skipped items and UTF-8 byte counts without printing the guidance.`,
    );
  } else {
    const parsed = parseReadFlags(args, true);
    if (parsed.error) {
      console.error(parsed.error);
      process.exitCode = 1;
    } else {
      buildContext(stage, { risks: parsed.selectedRisks, repair: parsed.repair, after: parsed.after, channel: parsed.channel })
        .then(result => show(result, parsed.stats))
        .catch(fail);
    }
  }
}
