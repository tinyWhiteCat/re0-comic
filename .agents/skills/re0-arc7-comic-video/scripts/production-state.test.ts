import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fishAudioModel, fishAudioVoiceA } from '../../../../src/server/narration/fish-audio.js';
const cli = fileURLToPath(new URL('./production-state.ts', import.meta.url));
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
function fixture() {
  const dir = mkdtempSync(path.join(tmpdir(), 're0-state-')); dirs.push(dir);
  const stateFile = path.join(dir, 'state.json');
  const run = (...args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', cli, args[0], stateFile, ...args.slice(1)], { encoding: 'utf8' });
  assert.equal(run('init').status, 0);
  const state = JSON.parse(readFileSync(stateFile, 'utf8')); state.episode = 'test-episode';
  for (const [stage, step] of Object.entries(state.stages) as Array<[string, {inputs: string[]; outputs: string[]}]>) {
    step.inputs = [stage + '.in']; step.outputs = [stage + '.out'];
    for (const file of [...step.inputs, ...step.outputs]) writeFileSync(path.join(dir, file), file);
  }
  state.stages.voice.inputs.push('voice-plan.json');
  writeFileSync(path.join(dir, 'voice-plan.json'), JSON.stringify({
    episode: state.episode, model: fishAudioModel, groups: [
      { id: 'intro', speaker: '旁白', voice: fishAudioVoiceA, displayText: 'RE 0，帝国篇原著解说。', text: 'R E 零，帝国篇原著解说。' },
    ],
  }));
  writeFileSync(stateFile, JSON.stringify(state));
  const configure = (stage: string, command: string[]) => { const j = JSON.parse(readFileSync(stateFile, 'utf8')); j.stages[stage].command = command; writeFileSync(stateFile, JSON.stringify(j)); };
  const freeze = (stage: string, overrides: Record<string, unknown> = {}) => {
    const current = JSON.parse(readFileSync(stateFile, 'utf8')).stages[stage];
    const report = { episode: 'test-episode', stage, passed: true, unresolvedIssues: [], userApproved: true, approvalReference: 'user-message-id', parametersChecked: true, pronunciationChecked: true, actualListening: false,
      files: Object.fromEntries([...current.inputs, ...current.outputs].map((file: string) => [file, createHash('sha256').update(readFileSync(path.join(dir, file))).digest('hex')])), ...overrides };
    writeFileSync(path.join(dir, stage + '.review.json'), JSON.stringify(report));
    return run('freeze', stage, stage + '.review.json');
  };
  const throughRender = () => { for (const s of ['storyboard', 'voice', 'alignment', 'visuals', 'sound', 'render']) assert.equal(freeze(s).status, 0, s); };
  return { dir, stateFile, run, freeze, throughRender, configure };
}
test('a character cannot inherit the narrator voice at run or freeze, even with matching evidence hashes', () => {
  const f = fixture();
  assert.equal(f.freeze('storyboard').status, 0);
  const file = path.join(f.dir, 'voice-plan.json');
  const plan = JSON.parse(readFileSync(file, 'utf8'));
  plan.groups.push({ id: '01', speaker: '加菲尔', voice: fishAudioVoiceA, displayText: '走！', text: '走！' });
  writeFileSync(file, JSON.stringify(plan));
  const marker = path.join(f.dir, 'speech-started');
  const args = [process.execPath, '-e', `require('fs').writeFileSync(${JSON.stringify(marker)},'bad')`];
  f.configure('voice', args);
  for (const result of [f.run('run', 'voice', '--', ...args), f.freeze('voice')]) {
    assert.equal(result.status, 1);
    assert.match(result.stderr, /加菲尔.*音色不符/);
  }
  assert.equal(existsSync(marker), false);
});
test('cannot execute rendering before reviewed voice; failed dependency never runs command', () => {
  const f = fixture(); assert.equal(f.freeze('storyboard').status, 0);
  const marker = path.join(f.dir, 'executed');
  const result = f.run('run', 'render', '--', process.execPath, '-e', `require('fs').writeFileSync(${JSON.stringify(marker)},'bad')`);
  assert.equal(result.status, 1); assert.equal(existsSync(marker), false);
});
test('approval, unresolved issues, stage identity and exact evidence hashes are required', () => {
  const f = fixture(); assert.equal(f.freeze('storyboard', { userApproved: false }).status, 1);
  assert.equal(f.freeze('storyboard').status, 0);
  assert.equal(f.freeze('voice', { unresolvedIssues: ['unclear first word'] }).status, 1);
  assert.equal(f.freeze('voice', { files: {} }).status, 1);
  assert.equal(f.freeze('voice', { stage: 'alignment' }).status, 1);
  assert.equal(f.freeze('voice').status, 0);
});
test('freeze deduplicates asset paths and check accepts legacy duplicates without hiding changes', () => {
  const f = fixture();
  const readState = () => JSON.parse(readFileSync(f.stateFile, 'utf8'));
  const state = readState();
  const step = state.stages.storyboard;
  writeFileSync(path.join(f.dir, 'design.json'), '{}');
  step.inputs = ['storyboard.in', 'design.json', 'storyboard.in'];
  step.outputs.push('storyboard.out');
  writeFileSync(f.stateFile, JSON.stringify(state));
  assert.equal(f.freeze('storyboard').status, 0);
  assert.equal(f.run('check', 'storyboard').status, 0);
  const saved = readState();
  assert.deepEqual(saved.stages.storyboard.inputs, ['storyboard.in', 'design.json']);
  assert.deepEqual(saved.stages.storyboard.outputs, ['storyboard.out']);
  saved.stages.storyboard.inputs = ['storyboard.in', 'storyboard.in'];
  writeFileSync(f.stateFile, JSON.stringify(saved));
  const removed = f.run('check', 'storyboard');
  assert.equal(removed.status, 2);
  assert.deepEqual(JSON.parse(removed.stdout).stages[0].reasons, ['changed-inputs-configuration']);

  // Older states kept duplicate entries next to a snapshot keyed by path.
  Object.assign(saved.stages.storyboard, step);
  const legacy = JSON.stringify(saved);
  writeFileSync(f.stateFile, legacy);
  assert.equal(f.run('check', 'storyboard').status, 0);
  assert.equal(readFileSync(f.stateFile, 'utf8'), legacy);
  assert.equal(f.freeze('voice').status, 0);
  writeFileSync(path.join(f.dir, 'storyboard.in'), 'updated');
  const changed = f.run('check', 'storyboard');
  assert.equal(changed.status, 2);
  assert.deepEqual(JSON.parse(changed.stdout).stages[0].reasons, ['changed:storyboard.in']);
  assert.equal(f.run('check', 'voice').status, 2);
});
test('alignment freeze checks native cues before they reach motion and sound even with matching evidence hashes', () => {
  const f = fixture();
  assert.equal(f.freeze('storyboard').status, 0);
  assert.equal(f.freeze('voice').status, 0);
  const state = JSON.parse(readFileSync(f.stateFile, 'utf8'));
  state.stages.alignment.outputs.push('timeline.json', 'cues.tsv');
  writeFileSync(f.stateFile, JSON.stringify(state));
  const cues = [{ zh: '松手。', en: 'Let go.', start: 0, end: 0.5 }];
  writeFileSync(path.join(f.dir, 'timeline.json'), JSON.stringify({
    fps: 24, frames: 24, shots: [{ id: '24', frame: 0, count: 24, cues }],
  }));
  const table = path.join(f.dir, 'cues.tsv');
  writeFileSync(table, '24\t0\t13\t松手。\tLet go.\n');
  const result = f.freeze('alignment');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /镜头 24.*退场帧.*check-cue-timing/);
  assert.equal(JSON.parse(readFileSync(f.stateFile, 'utf8')).stages.alignment.frozen, undefined);
  writeFileSync(table, '24\t0\t12\t松手。\tLet go.\n');
  assert.equal(f.freeze('alignment').status, 0);
  assert.equal(f.freeze('visuals').status, 0);
  assert.equal(f.freeze('sound').status, 0);
});

test('voice edits invalidate downstream even after refreeze; independent covers remain valid', () => {
  const f = fixture(); f.throughRender(); assert.equal(f.freeze('covers').status, 0);
  writeFileSync(path.join(f.dir, 'voice.out'), 'new audio');
  assert.equal(f.run('check', 'render').status, 2);
  assert.equal(f.freeze('voice').status, 0);
  assert.equal(f.run('check', 'render').status, 2);
  assert.equal(f.run('check', 'covers').status, 0);
});
test('covers do not execute before a current, explicit title approval is bound to the inputs', () => {
  const f = fixture();
  assert.equal(f.freeze('storyboard').status, 0);
  const marker = path.join(f.dir, 'generated');
  const args = [process.execPath, '-e', `require('fs').writeFileSync(${JSON.stringify(marker)},'ran')`];
  const run = () => f.run('run', 'covers', '--', ...args);
  f.configure('covers', args);
  assert.match(run().stderr, /covers\.titleApproval/);
  const state = JSON.parse(readFileSync(f.stateFile, 'utf8'));
  const record = 'title.json';
  state.stages.covers.titleApproval = record;
  writeFileSync(f.stateFile, JSON.stringify(state));
  const approve = (overrides: Record<string, unknown> = {}) => writeFileSync(path.join(f.dir, record), JSON.stringify({
    episode: state.episode, coverTitle: '奇迹的背后', userApproved: true, approvalReference: 'user-message-id', ...overrides,
  }));
  approve();
  assert.match(run().stderr, /covers\.inputs/);
  state.stages.covers.inputs.push(record);
  writeFileSync(f.stateFile, JSON.stringify(state));
  for (const invalid of [{ episode: 'another' }, { coverTitle: ' ' }, { userApproved: false }, { approvalReference: '' }]) {
    approve(invalid);
    const result = run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /confirm the cover title/);
  }
  assert.equal(existsSync(marker), false);
  approve();
  assert.equal(run().status, 0);
  assert.equal(existsSync(marker), true);
  assert.match(f.freeze('covers', { approvalReference: 'another-message' }).stderr, /same title approval/);
  assert.equal(f.freeze('covers').status, 0);
  assert.equal(JSON.parse(run().stdout).skipped, true);
  approve({ coverTitle: '新提案', userApproved: false });
  assert.equal(f.run('check', 'covers').status, 2);
  assert.match(run().stderr, /confirm the cover title/);
});
test('unapproved covers do not block render but do block complete packaging', () => {
  const f = fixture(); f.throughRender(); assert.equal(f.run('check', 'render').status, 0);
  assert.equal(f.freeze('review').status, 0);
  assert.equal(f.freeze('package').status, 1);
  assert.equal(f.freeze('covers').status, 0); assert.equal(f.freeze('package').status, 0);
});
test('successful execution is not a quality freeze; valid frozen stage is skipped', () => {
  const f = fixture(); assert.equal(f.freeze('storyboard').status, 0);
  const marker = path.join(f.dir, 'runs');
  const args = [process.execPath, '-e', `require('fs').appendFileSync(${JSON.stringify(marker)},'x')`];
  f.configure('voice', args);
  assert.equal(f.run('run', 'voice', '--', ...args).status, 0);
  assert.equal(f.run('check', 'voice').status, 2);
  assert.equal(f.freeze('voice').status, 0);
  const result = f.run('run', 'voice', '--', ...args);
  assert.equal(result.status, 0); assert.match(result.stdout, /"skipped":true/); assert.equal(readFileSync(marker, 'utf8'), 'x');
  f.configure('voice', [process.execPath, '-e', 'process.exit(99)']);
  assert.equal(f.run('check', 'voice').status, 2);
  assert.equal(f.run('run', 'voice', '--', process.execPath, '-e', 'process.exit(99)').status, 1);
});
test('changed evidence, missing assets and reinitialization cannot silently pass', () => {
  const f = fixture(); assert.equal(f.freeze('storyboard').status, 0);
  writeFileSync(path.join(f.dir, 'storyboard.review.json'), '{}');
  assert.equal(f.run('check', 'storyboard').status, 2);
  assert.equal(f.freeze('storyboard').status, 0);
  rmSync(path.join(f.dir, 'storyboard.out'));
  assert.equal(f.run('check', 'storyboard').status, 2);
  assert.equal(f.run('init').status, 1);
});

test('supports optional plan stage dependency and reclaims stale dead-PID lock directories', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 're0-state-plan-')); dirs.push(dir);
  const stateFile = path.join(dir, 'state.json');
  const run = (...args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', cli, args[0]!, stateFile, ...args.slice(1)], { encoding: 'utf8' });
  assert.equal(run('init', '--with-plan').status, 0);
  // The template is not a dependency until plan has configuration.
  const activeStages = () => JSON.parse(run('check').stdout).stages.map((s: { stage: string }) => s.stage);
  assert.ok(!activeStages().includes('plan'));
  const state = JSON.parse(readFileSync(stateFile, 'utf8')); state.episode = 'plan-episode';
  for (const s of ['plan', 'storyboard']) {
    state.stages[s].inputs = [`${s}.in`]; state.stages[s].outputs = [`${s}.out`];
    writeFileSync(path.join(dir, `${s}.in`), `${s}-in`);
    writeFileSync(path.join(dir, `${s}.out`), `${s}-out`);
  }
  writeFileSync(stateFile, JSON.stringify(state));
  assert.ok(activeStages().includes('plan'));

  // Simulate a crashed process leaving a dead PID lock directory.
  const lockDir = stateFile + '.lock';
  spawnSync(process.execPath, ['-e', `const fs=require('fs');fs.mkdirSync(${JSON.stringify(lockDir)});fs.writeFileSync(${JSON.stringify(path.join(lockDir, 'owner.json'))},JSON.stringify({pid:99999999,createdAt:1}));`]);
  assert.equal(existsSync(lockDir), true);

  const hashOf = (file: string) => createHash('sha256').update(readFileSync(path.join(dir, file))).digest('hex');
  const makeReview = (stage: string) => {
    const rev = `${stage}.review.json`;
    writeFileSync(path.join(dir, rev), JSON.stringify({
      episode: 'plan-episode', stage, passed: true, unresolvedIssues: [],
      userApproved: true, approvalReference: 'approved-v1',
      files: { [`${stage}.in`]: hashOf(`${stage}.in`), [`${stage}.out`]: hashOf(`${stage}.out`) },
    }));
    return rev;
  };
  // Storyboard is blocked until configured plan is frozen.
  assert.equal(run('freeze', 'storyboard', makeReview('storyboard')).status, 1);
  // Freezing plan reclaims stale lock and succeeds.
  assert.equal(run('freeze', 'plan', makeReview('plan')).status, 0);
  assert.equal(run('freeze', 'storyboard', makeReview('storyboard')).status, 0);
  // Changing plan output invalidates storyboard.
  writeFileSync(path.join(dir, 'plan.out'), 'updated-scene-plan');
  assert.equal(run('check', 'storyboard').status, 2);
});
