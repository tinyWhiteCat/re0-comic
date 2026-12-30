import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { fishAudioModel as model, fishAudioVoiceA } from '../../../../src/server/narration/fish-audio.js';
import { checkVoiceCast } from './check-voice-cast.js';

function setup(t: TestContext) {
  const dir = mkdtempSync(path.join(tmpdir(), 're0-voice-cast-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  function save(file: string, value: unknown) {
    writeFileSync(path.join(dir, file), JSON.stringify(value));
    return path.join(dir, file);
  }
  function role(speaker: string, voice: string, status = 'adopted', aliases: string[] = []) {
    return { speaker, voice, status, aliases, title: speaker, direction: '轻声' };
  }
  const intro = role('旁白', fishAudioVoiceA), old = role('甲', 'a'.repeat(32), 'candidate', ['别名']);
  const keep = role('乙', 'b'.repeat(32)), fresh = role('丙', old.voice);
  const cast = [intro, { ...old, status: 'adopted' }, keep, fresh];
  const episode = 'test';
  function record(id: string, speaker: string, voice: string) {
    const text = id + ' 的台词', file = (id === 'intro' ? '001' : id) + '.mp3';
    const audio = 'recording-' + id;
    writeFileSync(path.join(dir, file), audio);
    const body = { model, input: text, voice, response_format: 'mp3', provider: { only: ['fish-audio'] } };
    const request = { endpoint: 'https://openrouter.ai/api/v1/audio/speech', body };
    save(file + '.request.json', request);
    const group = { id, speaker, voice, text, displayText: text };
    const evidence = [{ id, sha256: createHash('sha256').update(audio).digest('hex') }];
    const review = { speaker, voice, review: '争执时语气变急，回答时放轻。', evidence };
    return { request, review, group, audio };
  }
  const records = [record('intro', '旁白', intro.voice), record('02a', '别名', old.voice), record('02b', '乙', keep.voice),
    record('03', '丙', fresh.voice), record('04', '甲', old.voice)];
  const plan = { episode, model, groups: records.map(r => r.group) };
  const review = { episode, reviews: [records[1].review, records[3].review] };
  const options = { plan: save('voice-plan.json', plan), baseline: save('initial.json', [intro, old, keep]), cast: save('cast.json', cast) };
  return { dir, save, cast, options, records, review, old, keep, intro };
}

test('bulk promotion cannot substitute for per-role listening evidence, including aliases and new speakers', async t => {
  const { options, save, review } = setup(t);
  const pending = await checkVoiceCast(options);
  assert.equal(pending.checked, 5);
  assert.equal(pending.passed, false);
  assert.deepEqual(pending.speakers.map(s => s.baseline), ['adopted', 'candidate', 'adopted', 'new']);
  assert.deepEqual(pending.speakers.filter(s => s.needsReview).map(s => s.speaker), ['甲', '丙']);
  assert.equal(pending.issues.length, 2);
  // Sharing the same voice ID must not let one speaker borrow another's review.
  const partial = await checkVoiceCast({ ...options, review: save('partial.json', { ...review, reviews: review.reviews.slice(0, 1) }) });
  assert.equal(partial.passed, false);
  assert.match(partial.issues.join(' '), /丙.*实听记录/);
  const complete = await checkVoiceCast({ ...options, review: save('cast-review.json', review) });
  assert.equal(complete.passed, true);
  assert.equal(complete.recordings.length, 10);
  assert(complete.recordings.every(path.isAbsolute));
  await assert.rejects(checkVoiceCast({ ...options, baseline: options.cast }), /现表/);
});

test('trial checks the selected takes before adoption, final also checks every unreviewed request', async t => {
  const { options, save, review, cast, old, records } = setup(t);
  const run = { ...options, review: save('review.json', review) };
  save('cast.json', [cast[0], old, ...cast.slice(2)]);
  const last = records[4].request;
  save('04.mp3.request.json', { ...last, body: { ...last.body, voice: fishAudioVoiceA } });
  const trial = await checkVoiceCast({ ...run, trial: true });
  assert.equal(trial.passed, true);
  assert.equal(trial.checked, 2);
  const final = await checkVoiceCast(run);
  assert.equal(final.passed, false);
  assert.match(final.issues.join(' '), /甲.*仍是候选.*04.*实际请求/);
});

test('the opening snapshot stays bound to the review and empty trials cannot silently pass', async t => {
  const { options, cast, save, review } = setup(t);
  const { baselineSha256 } = await checkVoiceCast(options);
  const bound = save('bound.json', { ...review, baselineSha256 });
  assert.equal((await checkVoiceCast({ ...options, review: bound })).passed, true);
  save('initial.json', cast);
  await assert.rejects(checkVoiceCast({ ...options, review: bound }), /摘要不符/);
  const trial = await checkVoiceCast({ ...options, trial: true });
  assert.equal(trial.passed, false);
  assert.match(trial.issues.join(' '), /组号/);
  assert.equal((await checkVoiceCast(options)).passed, true);
});

test('a changed voice needs evidence for its own ID, speaker, episode and actual recording', async t => {
  const { options, save, review, old, intro, keep, dir } = setup(t);
  const run = { ...options, baseline: save('initial.json', [intro, { ...old, status: 'adopted', voice: 'd'.repeat(32) }, keep]) };
  assert.equal((await checkVoiceCast(run)).speakers.find(r => r.speaker === '甲')?.changed, true);
  const check = (change: object) => checkVoiceCast({ ...run, review: save('review.json', {
    ...review, reviews: [{ ...review.reviews[0], ...change }, review.reviews[1]],
  }) });
  assert.match((await check({ voice: 'd'.repeat(32) })).issues.join(' '), /另一音色/);
  await assert.rejects(check({ evidence: review.reviews[1].evidence }), /归属不符/);
  await assert.rejects(check({ actualListening: false }));
  await assert.rejects(checkVoiceCast({ ...run, review: save('review.json', { ...review, episode: 'other' }) }), /本节/);
  assert.equal((await check({})).passed, true);
  writeFileSync(path.join(dir, '02a.mp3'), 'other take');
  assert.match((await check({})).issues.join(' '), /02a.*实听文件/);
});

test('retakes use the selected path and reject stale prompts, missing records and duplicate files', async t => {
  const { dir, save, options, review, records } = setup(t);
  const take = records[4];
  const run = { ...options, review: save('review.json', review), files: save('files.json', { '04': 'take2.mp3' }) };
  writeFileSync(path.join(dir, 'take2.mp3'), take.audio);
  assert.match((await checkVoiceCast(run)).issues.join(' '), /04.*缺少/);
  save('take2.mp3.request.json', { ...take.request, body: { ...take.request.body, input: '旧稿' } });
  assert.match((await checkVoiceCast(run)).issues.join(' '), /口播/);
  save('take2.mp3.request.json', take.request);
  assert.equal((await checkVoiceCast(run)).passed, true);
  save('files.json', { '04': '02a.mp3' });
  await assert.rejects(checkVoiceCast(run), /重复/);
});
