import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fishAudioModel, fishAudioVoiceA } from '../../../../src/server/narration/fish-audio.js';
import { loadFishCast, readFishPlan, resolveFishPlan } from '../../../../scripts/lib/fish-cast.js';
import { loadIntroContract, validateIntroPlan } from '../../../../scripts/lib/re0-intro-contract.js';

const intro = { id: 'intro', speaker: '旁白', displayText: 'RE 0，帝国篇原著解说。', text: 'R E 零，帝国篇原著解说。' };
const line = (id: string, speaker: string) => ({ id, speaker, displayText: '等等！', text: '等等！', shotIds: ['01'] });
const draft = { episode: '01', groups: [intro, line('01a', '米迪亚姆'), line('01b', '佩特拉'), line('01c', '米迪娅姆')] };

test('Fish keeps each speaker consistent across spelling variants and episodes', async () => {
  const cast = await loadFishCast();
  const plan = resolveFishPlan(draft, cast);
  const [brand, first, other, repeated] = plan.groups;
  assert.equal(brand.voice, fishAudioVoiceA);
  assert.equal(first.speaker, '米迪娅姆');
  assert.deepEqual([first.speaker, first.voice], [repeated.speaker, repeated.voice]);
  assert.equal(other.speaker, '佩特拉');
  assert.equal(plan.model, fishAudioModel);
  assert.deepEqual(resolveFishPlan(plan, cast), plan);
  const next = resolveFishPlan({ episode: '02', groups: [intro, line('02', '佩特拉')] }, cast);
  assert.equal(next.groups[1].voice, other.voice);
});

test('第 97 节的「幼年昴」和第 98 节的「昴」分别保留各自的童声', async () => {
  const cast = await loadFishCast();
  const groups = [intro, line('32-03', '幼年昴'), line('41-01', '昴（幼年）')];
  const options = { requireAdopted: true };
  const plan = resolveFishPlan({ episode: '97', groups }, cast, options);
  const [, child, alias] = plan.groups;
  assert.equal(child.voice, '32c775efe12d461288c67310f4f12ebb');
  assert.deepEqual([alias.speaker, alias.voice], ['幼年昴', child.voice]);
  const next = resolveFishPlan({ episode: '98', groups: [intro, line('01', '菜月昴')] }, cast, options);
  assert.equal(next.groups[1].speaker, '昴');
  assert.equal(next.groups[1].voice, '75de42d9e8bb4f88ae58315d89c47e4d');
  for (const voice of [next.groups[1].voice, '4094f6cef28a452f933eeaa670b93e52']) {
    const stale = { ...plan, groups: [intro, { ...child, voice }] };
    assert.throws(() => resolveFishPlan(stale, cast), /幼年昴.*音色不符/);
  }
});

test('shared Fish voices keep separate speakers and require approval for each role', async () => {
  const cast = await loadFishCast() as { speaker: string; voice: string }[];
  const shared = { episode: '93', groups: [intro, line('01', '库娜'), line('02', '普莉希拉')] };
  const options = { requireAdopted: true };
  const plan = resolveFishPlan(shared, cast, options);
  const [, first, second] = plan.groups;
  assert.deepEqual([first.speaker, second.speaker], ['库娜', '普莉希拉']);
  assert.equal(first.voice, second.voice);
  assert.deepEqual(resolveFishPlan(plan, cast, options), plan);
  const trial = cast.map(row => row.speaker === '库娜' ? { ...row, status: 'candidate' } : row);
  assert.throws(() => resolveFishPlan(plan, trial, options), /库娜.*实听定稿/);
  assert.doesNotThrow(() => resolveFishPlan({ ...plan, groups: [intro, second] }, trial, options));
});

test('a rejected Fish voice stays excluded for that role across aliases and ID casing', async () => {
  const cast = await loadFishCast() as { speaker: string; aliases?: string[]; voice: string; rejectedVoices?: string[] }[];
  for (const speaker of ['卡夫马', '加菲尔', '玛德琳', '荷莉']) {
    const row = cast.find(r => r.speaker === speaker);
    assert.ok(row);
    const rejected = row.rejectedVoices?.[0];
    assert.ok(rejected);
    const plan = { episode: '89', groups: [intro, line('01', row.aliases?.[0] ?? speaker)] };
    const group = resolveFishPlan(plan, cast).groups[1];
    assert.equal(group.speaker, speaker);
    assert.notEqual(group.voice, rejected);
    const stale = cast.map(r => r === row ? { ...r, voice: rejected.toUpperCase() } : r);
    assert.throws(() => resolveFishPlan(plan, stale), /已排除/);
  }
});

test('rejects ambiguous aliases, wrong narration, unregistered speakers, stale assignments and non-Fish input', async () => {
  const cast = await loadFishCast() as { speaker: string; voice: string; aliases?: string[] }[];
  const extra = { ...cast[0], speaker: '另一个人', aliases: ['佩特拉'] };
  assert.throws(() => resolveFishPlan(draft, [...cast, extra]), /重复的说话人/);
  const wrongNarrator = cast.map(row => row.speaker === '旁白' ? { ...row, voice: '0'.repeat(32) } : row);
  assert.throws(() => resolveFishPlan(draft, wrongNarrator), /旁白须使用/);
  const check = (change: object) => resolveFishPlan({ ...draft, ...change }, cast);
  assert.throws(() => check({ groups: [intro, line('1', '未配角')] }), /未登记/);
  assert.throws(() => check({ groups: [intro, intro] }), /重复的配音组/);
  assert.throws(() => check({ groups: [{ ...intro, speaker: '佩特拉' }] }), /片头只能/);
  assert.throws(() => check({ groups: [intro, { ...line('1', '加菲尔'), voice: fishAudioVoiceA }] }), /音色不符/);
  assert.throws(() => check({ groups: [intro, { ...line('1', '佩特拉'), speaker: '' }] }));
  assert.throws(() => check({ model: 'not-fish' }));
  assert.throws(() => check({ voice: fishAudioVoiceA }));
  assert.throws(() => resolveFishPlan(draft, cast, { episode: '02' }), /与本节不符/);
  const trial = cast.map(row => ({ ...row, status: row.speaker === '佩特拉' ? 'candidate' : 'adopted' }));
  assert.throws(() => resolveFishPlan(draft, trial, { requireAdopted: true }), /佩特拉.*实听定稿/);
});

test('Fish CLI checks all groups before synthesis and records each actual voice without auth headers', async t => {
  const dir = mkdtempSync(path.join(tmpdir(), 're0-fish-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL('../../../../scripts/fish-audio-tts.ts', import.meta.url));
  const source = path.join(dir, 'lines.json'), frozen = path.join(dir, 'voice-plan.json');
  writeFileSync(source, JSON.stringify(draft));
  await assert.rejects(readFishPlan(source), /--check/);
  const mock = `globalThis.fetch = async () => new Response(process.env.TEST_AUDIO ? Buffer.from(process.env.TEST_AUDIO, 'base64') : null, { status: process.env.TEST_AUDIO ? 200 : 500, headers: { 'Content-Type': 'audio/mpeg' } })`;
  const run = (audio: string, ...args: string[]) => spawnSync(process.execPath,
    ['--import', 'tsx', '--import', 'data:text/javascript,' + encodeURIComponent(mock), cli, ...args], {
      encoding: 'utf8', env: { ...process.env, OPENROUTER_API_KEY: 'fixture-secret', OPENROUTER_APIKEY: '',
        OPENROUTER_TTS_VOICE: 'wrong-default', TEST_AUDIO: audio },
    });
  const result = run('', '--plan', source, '--check');
  assert.equal(result.status, 0, result.stderr);
  writeFileSync(frozen, result.stdout);
  const plan = await readFishPlan(frozen);
  const audio = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono', '-t', '0.2', '-f', 'mp3', '-']);
  assert.equal(audio.status, 0);
  for (const group of plan.groups.slice(0, 3)) {
    const output = path.join(dir, group.id + '.mp3');
    const recorded = run(audio.stdout.toString('base64'), '--plan', frozen, '--group', group.id, '--output', output);
    assert.equal(recorded.status, 0, recorded.stderr);
    const record = readFileSync(output + '.request.json', 'utf8');
    assert.doesNotMatch(record, /fixture-secret|authorization|wrong-default/i);
    const request = JSON.parse(record);
    assert.equal(request.body.voice, group.voice);
    assert.equal(request.body.input, group.text);
    assert.deepEqual(request.body.provider.only, ['fish-audio']);
    if (group.id === 'intro') validateIntroPlan(plan, await loadIntroContract(), undefined, request);
  }
});
