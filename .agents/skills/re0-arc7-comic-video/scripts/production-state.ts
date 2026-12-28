import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const baseDependencies = {
  plan: [],
  storyboard: [], voice: ['storyboard'], alignment: ['voice'],
  visuals: ['alignment'], sound: ['alignment'], render: ['visuals', 'sound'],
  review: ['render'], covers: ['storyboard'], package: ['review', 'covers'], delivery: ['package'],
} satisfies Record<string, string[]>;
type Stage = keyof typeof baseDependencies;
type StageConfig = { command?: string[]; titleApproval?: string };
type Snapshot = StageConfig & { inputs: Record<string, string>; outputs: Record<string, string>; evidence: string; evidenceHash: string; dependencies: Record<string, string>; frozenAt: string };
type Step = StageConfig & { inputs: string[]; outputs: string[]; frozen?: Snapshot };
type State = { version: 1; episode: string; stages: Partial<Record<Stage, Step>> & Record<Exclude<Stage, 'plan'>, Step> };
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const allStages = Object.keys(baseDependencies) as Stage[];
const requiredStages = allStages.filter((s): s is Exclude<Stage, 'plan'> => s !== 'plan');
const staleLockAgeMs = 5 * 60 * 1000;

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

async function acquireLock(lockDir: string): Promise<void> {
  const ownerFile = path.join(lockDir, 'owner.json');
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await mkdir(lockDir);
      await writeFile(ownerFile, JSON.stringify({ pid: process.pid, createdAt: Date.now() }));
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || attempt > 0) throw error;
      let reclaimable = false;
      try {
        const owner = JSON.parse(await readFile(ownerFile, 'utf8')) as { pid?: number };
        if (typeof owner.pid === 'number' && !isProcessAlive(owner.pid)) reclaimable = true;
      } catch {
        const info = await stat(lockDir).catch(() => null);
        if (info && Date.now() - info.mtimeMs > staleLockAgeMs) reclaimable = true;
      }
      if (!reclaimable) throw error;
      await rm(lockDir, { recursive: true, force: true });
    }
  }
}

const [command, filename, target, ...rest] = process.argv.slice(2);
if (!command || command === '--help') {
  console.log('Usage: production-state.ts init STATE [--with-plan] | check STATE [STAGE] | freeze STATE STAGE EVIDENCE | run STATE STAGE -- COMMAND [ARGS...]\nPaths in state/evidence are relative to STATE. --with-plan adds an empty stages.plan. The storyboard prerequisite activates when plan has an input, an output or a frozen snapshot.\nBefore running a covers command, set stages.covers.titleApproval to an input JSON file with episode, coverTitle, userApproved and approvalReference.');
  process.exit(0);
}
const main = async () => {
  if (!filename) throw Error('State path required');
  const stateFile = path.resolve(filename), directory = path.dirname(stateFile);
  const local = (file: string) => path.resolve(directory, file);
  const hashes = new Map<string, Promise<string>>();
  const hash = (file: string) => {
    const absolute = local(file);
    if (!hashes.has(absolute)) hashes.set(absolute, (async () => {
      const h = createHash('sha256'); for await (const chunk of createReadStream(absolute)) h.update(chunk); return h.digest('hex');
    })());
    return hashes.get(absolute)!;
  };
  const save = async (state: State, previous?: string) => {
    await mkdir(directory, { recursive: true });
    const lock = stateFile + '.lock';
    await acquireLock(lock);
    try {
      let current: string | undefined;
      try { current = await readFile(stateFile, 'utf8'); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
      if (current !== previous) throw Error('State changed; reread before saving');
      const tmp = stateFile + `.${process.pid}.tmp`;
      await writeFile(tmp, JSON.stringify(state, null, 2) + '\n'); await rename(tmp, stateFile);
    } finally { await rm(lock, { recursive: true, force: true }); }
  };
  if (command === 'init') {
    if ((target && target !== '--with-plan') || rest.length) throw Error('Unexpected init arguments');
    const initStages = target === '--with-plan' ? allStages : requiredStages;
    await save({ version: 1, episode: 'SET_EPISODE', stages: Object.fromEntries(initStages.map(s => [s, { inputs: [], outputs: [] }])) as unknown as State['stages'] });
    console.log(JSON.stringify({ initialized: stateFile, configured: false, withPlan: target === '--with-plan' })); return;
  }
  const original = await readFile(stateFile, 'utf8');
  const state: State = JSON.parse(original);
  if (state.version !== 1 || typeof state.episode !== 'string' || !state.stages) throw Error('Invalid state');
  for (const s of allStages) {
    const step = state.stages[s];
    if (s === 'plan' && !step) continue;
    if (step?.command && (!Array.isArray(step.command) || !step.command.length || step.command.some(v => typeof v !== 'string'))) throw Error(`Invalid command: ${s}`);
    if (!step || !Array.isArray(step.inputs) || !Array.isArray(step.outputs) || [...step.inputs, ...step.outputs].some(f => typeof f !== 'string' || !f.trim())) throw Error(`Invalid paths: ${s}`);
  }
  if (target && !allStages.includes(target as Stage)) throw Error('Unknown stage');

  const planConfigured = Boolean(
    state.stages.plan && (state.stages.plan.inputs.length > 0 || state.stages.plan.outputs.length > 0 || state.stages.plan.frozen),
  );
  const activeStages: Stage[] = planConfigured ? allStages : requiredStages;
  const stageDeps = (s: Stage): Stage[] => {
    if (s === 'storyboard' && planConfigured) return ['plan'];
    return baseDependencies[s] as Stage[];
  };
  const stepOf = (s: Stage): Step => {
    if (!state.stages[s]) state.stages[s] = { inputs: [], outputs: [] };
    return state.stages[s]!;
  };

  const fingerprint = (s: Stage) => digest(JSON.stringify(stepOf(s).frozen?.outputs ?? {}));
  const memo = new Map<Stage, Promise<string[]>>();
  const inspect = (s: Stage): Promise<string[]> => {
    if (!memo.has(s)) memo.set(s, (async () => {
      const step = stepOf(s), reasons: string[] = [];
      for (const dep of stageDeps(s)) {
        if ((await inspect(dep)).length) reasons.push(`dependency:${dep}`);
        else if (step.frozen && step.frozen.dependencies[dep] !== fingerprint(dep)) reasons.push(`changed-dependency:${dep}`);
      }
      if (!step.inputs.length || !step.outputs.length) reasons.push('unconfigured');
      const frozen = step.frozen;
      if (!frozen) return [...reasons, 'not-frozen'];
      if (JSON.stringify(step.command) !== JSON.stringify(frozen.command)) reasons.push('changed-command');
      if (s === 'covers' && step.titleApproval !== frozen.titleApproval) reasons.push('changed-title-approval');
      for (const kind of ['inputs', 'outputs'] as const) {
        // Older states can list a path more than once, but snapshots are keyed by path.
        const files = new Set(step[kind]);
        if (JSON.stringify([...files].sort()) !== JSON.stringify(Object.keys(frozen[kind]).sort())) reasons.push(`changed-${kind}-configuration`);
        for (const file of files) {
          try { if (await hash(file) !== frozen[kind][file]) reasons.push(`changed:${file}`); }
          catch { reasons.push(`missing:${file}`); }
        }
      }
      try { if (await hash(frozen.evidence) !== frozen.evidenceHash) reasons.push('changed-evidence'); } catch { reasons.push('missing-evidence'); }
      return reasons;
    })());
    return memo.get(s)!;
  };
  if (command === 'check') {
    const selected = target ? [target as Stage] : activeStages;
    const results = await Promise.all(selected.map(async s => ({ stage: s, valid: !(await inspect(s)).length, reasons: await inspect(s) })));
    console.log(JSON.stringify({ episode: state.episode, stages: results }, null, 2));
    if (results.some(r => !r.valid)) process.exitCode = 2;
    return;
  }
  if (!target) throw Error('Stage required');
  const stage = target as Stage, step = stepOf(stage);
  for (const dep of stageDeps(stage)) if ((await inspect(dep)).length) throw Error(`Blocked: ${dep} is not frozen or has changed`);
  if (!step.inputs.length || !step.outputs.length) throw Error('Configure stage inputs and outputs first');
  for (const file of step.inputs) await hash(file);
  const approvedTitleReference = async (): Promise<string> => {
    const file = step.titleApproval;
    if (!file || !step.inputs.includes(file)) {
      throw Error('Blocked: set covers.titleApproval to the approved title record in covers.inputs');
    }
    const record = JSON.parse(await readFile(local(file), 'utf8'));
    if (record?.episode !== state.episode || typeof record.coverTitle !== 'string' || !record.coverTitle.trim() ||
        record.userApproved !== true || typeof record.approvalReference !== 'string' || !record.approvalReference.trim()) {
      throw Error('Blocked: confirm the cover title for this episode before generating materials');
    }
    return record.approvalReference;
  };
  async function checkVoiceInputs() {
    const plans = step.inputs.filter(file => path.basename(file) === 'voice-plan.json');
    const policies = step.inputs.filter(file => path.basename(file) === 'intro-contract.json');
    if (plans.length !== 1 || policies.length > 1) {
      throw Error('voice.inputs 需要一份 voice-plan.json，可附一份本节 intro-contract.json');
    }
    const { readFishPlan } = await import('../../../../scripts/lib/fish-cast.js');
    await readFishPlan(local(plans[0]), {
      episode: state.episode, policyFile: policies[0] && local(policies[0]), requireAdopted: command === 'freeze',
    });
  }
  if (command === 'run') {
    if (rest[0] !== '--' || !rest[1]) throw Error('Expected -- COMMAND [ARGS...]');
    if (!step.command || JSON.stringify(step.command) !== JSON.stringify(rest.slice(1))) throw Error('Configure the exact command array in this stage before run');
    if (!(await inspect(stage)).length) { console.log(JSON.stringify({ stage, skipped: true, reason: 'frozen-files-unchanged' })); return; }
    if (stage === 'covers') await approvedTitleReference();
    if (stage === 'voice') await checkVoiceInputs();
    const result = spawnSync(rest[1], rest.slice(2), { stdio: 'inherit', shell: false });
    if (result.error) throw result.error;
    if (result.status !== 0) throw Error(`Command failed: ${result.status ?? result.signal}`);
    console.log(JSON.stringify({ stage, commandCompleted: true, frozen: false, next: 'Review outputs, then freeze with evidence' })); return;
  }
  if (command !== 'freeze' || rest.length !== 1) throw Error('Expected freeze STATE STAGE EVIDENCE');
  step.inputs = [...new Set(step.inputs)];
  step.outputs = [...new Set(step.outputs)];
  const evidenceFile = rest[0]!;
  if ([...step.inputs, ...step.outputs].some(f => local(f) === local(evidenceFile))) throw Error('Evidence must be separate from stage assets');
  const evidence = JSON.parse(await readFile(local(evidenceFile), 'utf8'));
  if (evidence.episode !== state.episode || evidence.stage !== stage) throw Error('Evidence belongs to another episode or stage');
  if (evidence.passed !== true || !evidence.files || !Array.isArray(evidence.unresolvedIssues) || evidence.unresolvedIssues.length) throw Error('Evidence must pass with no unresolved issues');
  if (['storyboard', 'covers'].includes(stage) && (evidence.userApproved !== true || !evidence.approvalReference?.trim())) throw Error('Actual user approval reference required');
  if (stage === 'covers' && (step.command || step.titleApproval !== undefined) &&
      evidence.approvalReference !== await approvedTitleReference()) {
    throw Error('Cover review must reference the same title approval as the generation input');
  }
  if (stage === 'voice' && (evidence.parametersChecked !== true || evidence.pronunciationChecked !== true || typeof evidence.actualListening !== 'boolean')) throw Error('Voice parameters, pronunciation review and listening scope required');
  if (stage === 'voice') await checkVoiceInputs();
  if (stage === 'alignment') {
    const named = (name: string) => step.outputs.filter(file => path.basename(file) === name);
    const timelines = named('timeline.json'), tables = named('cues.tsv');
    // Only the unambiguous native pair is inferred. Other exports can have different time bases.
    if (timelines.length === 1 && tables.length === 1) {
      const { checkCueTiming } = await import('./check-cue-timing.js');
      const [timing, table] = await Promise.all([timelines[0], tables[0]].map(file => readFile(local(file), 'utf8')));
      const report = checkCueTiming(JSON.parse(timing), table);
      if (!report.passed) throw Error(`字幕与时间线核对失败（${report.issues.length} 处）。${report.issues[0]} 运行 check-cue-timing.ts 查看全部差异。`);
    }
  }
  const inputs: Record<string, string> = {}, outputs: Record<string, string> = {};
  for (const [files, into] of [[step.inputs, inputs], [step.outputs, outputs]] as const) for (const file of files) {
    const actual = await hash(file); if (evidence.files[file] !== actual) throw Error(`Evidence not bound to current file: ${file}`); into[file] = actual;
  }
  step.frozen = { inputs, outputs, command: step.command, titleApproval: step.titleApproval, evidence: evidenceFile, evidenceHash: await hash(evidenceFile), dependencies: Object.fromEntries(stageDeps(stage).map(dep => [dep, fingerprint(dep)])), frozenAt: new Date().toISOString() };
  await save(state, original);
  console.log(JSON.stringify({ stage, frozen: true, fingerprint: fingerprint(stage) }));
};
main().catch(error => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
