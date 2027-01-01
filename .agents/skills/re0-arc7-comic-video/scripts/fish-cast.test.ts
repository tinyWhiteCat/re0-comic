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

test('第 96、97 节的「幼年昴」和第 98 节的「昴」连同别名统一使用 TDKpro', async () => {
  const cast = await loadFishCast();
  const tdk = '6cd1ff0b5de0466da930c1993629704a';
  const roles = [
    { episode: '96', speaker: '幼年昴', aliases: ['小昴', '幼年菜月昴', '菜月昴（幼年）'] },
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

test('explicit child directions flag an ambiguous name before synthesis without inferring from dialogue', async () => {
  const cast = await loadFishCast();
  const resolve = (speaker: string, text: string) => resolveFishPlan({
    episode: 'other', groups: [intro, { ...line('45-1', speaker), text }],
  }, cast).groups[1];
  for (const text of ['[八岁小男孩，明亮清脆的高音童声]我知道了。', '[高音调，动画片八岁小男孩的童声，轻快带笑]我知道了。']) {
    assert.throws(() => resolve('菜月昴', text), /45-1.*幼年昴/);
    assert.throws(() => resolve('常态昴', text), /45-1.*幼年昴/);
    assert.equal(resolve('小昴', text).speaker, '幼年昴');
  }
  for (const text of ['八岁小男孩从哪儿来？', '[对八岁小男孩说]我知道了。', '[不要用童声]我知道了。']) {
    assert.equal(resolve('昴', text).speaker, '昴');
  }
  assert.equal(resolve('旁白', '[童声]小昴来了。').speaker, '旁白');
  assert.equal(resolve('佩特拉', '[小女孩]真的？').speaker, '佩特拉');
});

test('legacy child recordings keep their locked voice while explicit speaker checks still apply', async () => {
  const cast = await loadFishCast();
  const old = { ...line('01', '昴'), text: '[八岁小男孩，童声]来了！', voice: '6cd1ff0b5de0466da930c1993629704a' };
  const plan = { episode: '98', groups: [intro, old] };
  assert.equal(resolveFishPlan(plan, cast).groups[1].voice, old.voice);
  assert.throws(() => resolveFishPlan({ ...plan, speakerChecks: [{ groupIds: ['01'], speaker: '幼年昴' }] }, cast), /分镜指定/);
  assert.throws(() => resolveFishPlan({ ...plan, groups: [intro, { ...old, voice: '4094f6cef28a452f933eeaa670b93e52' }] }, cast), /童声/);
});

test('storyboard speaker checks follow specific groups even for aliases and shared voices', async () => {
  const cast = await loadFishCast();
  const groups = [intro, line('45-1', '小昴'), line('47-1', '幼年菜月昴'), line('flashback', '昴')];
  const check = { groupIds: ['45-1', '47-1'], speaker: '幼年昴' };
  const draft = { episode: '96', groups, speakerChecks: [check] };
  const plan = resolveFishPlan(draft, cast);
  assert.deepEqual(plan.speakerChecks, [check]);
  assert.deepEqual(plan.groups.map(g => g.speaker), ['旁白', '幼年昴', '幼年昴', '昴']);
  assert.deepEqual(resolveFishPlan(plan, cast), plan);
  const policy = await loadIntroContract();
  const unchecked = resolveFishPlan({ episode: draft.episode, groups }, cast);
  assert.deepEqual(validateIntroPlan(plan, policy), validateIntroPlan(unchecked, policy));
  for (const speaker of ['昴', '加菲尔']) {
    const wrong = groups.map(g => g.id === '47-1' ? { ...g, speaker } : g);
    assert.throws(() => resolveFishPlan({ ...draft, groups: wrong }, cast), /47-1.*幼年昴/);
  }
  const checkGroups = (...groupIds: string[]) =>
    resolveFishPlan({ ...draft, speakerChecks: [check, { speaker: '昴', groupIds }] }, cast);
  assert.throws(() => checkGroups('intro'), /片头/);
  assert.throws(() => checkGroups('45-1'), /重复.*45-1/);
  assert.throws(() => checkGroups('unknown'), /不存在.*unknown/);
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
  for (const speaker of ['卡夫马', '加菲尔', '玛德琳', '荷莉', '埃布尔']) {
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
  const expected = [{ groupIds: ['01a'], speaker: '幼年昴' }];
  writeFileSync(source, JSON.stringify({ ...draft, speakerChecks: expected }));
  const failed = run('', '--plan', source, '--check');
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /01a.*幼年昴/);
  writeFileSync(frozen, JSON.stringify({ ...JSON.parse(result.stdout), speakerChecks: expected }));
  const blocked = run('', '--plan', frozen, '--group', 'intro', '--output', path.join(dir, 'intro.mp3'));
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /01a.*幼年昴/);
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
