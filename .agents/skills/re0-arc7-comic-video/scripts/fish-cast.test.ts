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

test('第 97 节的「幼年昴」和第 98 节的「昴」连同别名统一使用 TDKpro', async () => {
  const cast = await loadFishCast();
  const tdk = '6cd1ff0b5de0466da930c1993629704a';
  const roles = [
    { episode: '97', speaker: '幼年昴', aliases: ['昴（幼年）', '菜月昴（幼年）', '幼年菜月昴', '缩小后的昴'] },
    { episode: '98', speaker: '昴', aliases: ['菜月昴', '菜月·昴', '菜月・昴'] },
  ];
  for (const { episode, speaker, aliases } of roles) {
    const lines = [speaker, ...aliases].map((name, i) => line(`01-${i + 1}`, name));
    const plan = resolveFishPlan({ episode, groups: [intro, ...lines] }, cast, { requireAdopted: true });
    for (const group of plan.groups.slice(1)) {
      assert.deepEqual([group.speaker, group.voice], [speaker, tdk]);
    }
    for (const voice of ['32c775efe12d461288c67310f4f12ebb', '75de42d9e8bb4f88ae58315d89c47e4d', '4094f6cef28a452f933eeaa670b93e52']) {
      const stale = { episode, groups: [intro, { ...lines[0], voice }] };
      assert.throws(() => resolveFishPlan(stale, cast), /昴.*音色不符/);
    }
  }
  const normal = resolveFishPlan({ episode: '01', groups: [intro, line('01', '常态昴')] }, cast);
  assert.notEqual(normal.groups[1].voice, tdk);
});

test('维茨和古斯塔夫跨节沿用试听定稿的音色', async () => {
  const cast = await loadFishCast();
  const groups = [intro, line('19-02', '维茨'), line('30-01', '古斯塔夫')];
  for (const episode of ['97', '98']) {
    const [, weitz, gustav] = resolveFishPlan({ episode, groups }, cast, { requireAdopted: true }).groups;
    assert.equal(weitz.voice, '3ebbc3083add43d68aef50815e561316');
    assert.equal(gustav.voice, 'a6a518d79f614049ae147453087da986');
  }
});

test('第 97 节新增的角色均已定音，塞西的排除项不影响路伊', async () => {
  const cast = await loadFishCast() as { speaker: string; rejectedVoices?: string[] }[];
  const speakers = ['士兵', '贝尔斯提兹', '假皇帝文森特', '卫兵', '赫莱茵', '伊德拉', '路伊', '坦萨', '战团众人'];
  const groups = [intro, line('20-01', '塞西'), ...speakers.map((name, i) => line(String(i + 1), name))];
  const [, ceci, ...others] = resolveFishPlan({ episode: '97', groups }, cast, { requireAdopted: true }).groups;
  assert.deepEqual([ceci.speaker, ceci.voice], ['塞西尔斯', '92bb1b9e0aff4bb2bba6fcb3e19f5e96']);
  assert.deepEqual(others.map(g => g.speaker), speakers);
  const louis = others.find(g => g.speaker === '路伊');
  assert.ok(louis);
  assert.ok(cast.find(row => row.speaker === ceci.speaker)?.rejectedVoices?.includes(louis.voice));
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
