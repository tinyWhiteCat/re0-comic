import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkRetakeTiming } from './check-retake-timing.js';

async function fixture(t: TestContext) {
  const dir = await mkdtemp(path.join(tmpdir(), 'voice-timing-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const save = (file: string, value: unknown) => writeFile(path.join(dir, file), JSON.stringify(value));
  const cue = { zh: '得去。可是……', start: 4, end: 7, onset: 4.05, release: 6.7 };
  const patch = { id: 'a', start: 4.02, duration: 1, zh: '得去。', sha256: 'a'.repeat(64) };
  const asr = { id: 'a', sha256: patch.sha256, chars: [{ start: 0.02, end: 0.4 }, { start: 0.5, end: 0.94 }] };
  const cues = (captions: typeof cue[]) => save('cues.json', { shots: [{ id: '07', captions }] });
  await cues([cue]);
  await save('edits.json', [patch]);
  await save('a.json', asr);
  const args = [path.join(dir, 'cues.json'), path.join(dir, 'edits.json'), dir] as const;
  const check = () => checkRetakeTiming(...args);
  const cli = () => spawnSync(process.execPath, ['--import', 'tsx',
    fileURLToPath(new URL('./check-retake-timing.ts', import.meta.url)), ...args], { encoding: 'utf8' });
  return { save, cue, cues, patch, asr, check, cli, file: args[0] };
}

test('prefix retakes only change voice onset, even with unchanged subtitles and repeated lines', async t => {
  const { cues, cue, cli, file } = await fixture(t);
  await cues([{ ...cue, start: 1, end: 3, onset: 1, release: 2.9 }, cue]);
  const original = await readFile(file, 'utf8');
  const result = cli();
  assert.equal(result.status, 2, result.stderr);
  const { scope, checks: [row] } = JSON.parse(result.stdout);
  assert.match(scope, /只比对替换端点.*保留端.*字幕时间仅供对照/);
  assert.deepEqual([row.shot, row.captionIndex, row.replaced], ['07', 1, 'prefix']);
  assert.deepEqual(row.subtitleMs, [4000, 7000]);
  assert.deepEqual(row.expectedMs, [4040, 6700]);
  assert.equal(await readFile(file, 'utf8'), original);
  await cues([{ ...cue, onset: 4.04 }]);
  assert.equal(cli().status, 0);
});

test('whole lines check both endpoints at publication precision and a suffix keeps the original onset', async t => {
  const { cues, cue, patch, save, check } = await fixture(t);
  await cues([{ ...cue, zh: patch.zh, onset: 4.0401, release: 4.9 }]);
  const r = await check();
  assert.equal(r.passed, false);
  assert.deepEqual(r.checks[0].expectedMs, [4040, 4960]);
  await cues([{ ...cue, zh: patch.zh, onset: 4.0401, release: 4.9601 }]);
  assert.equal((await check()).passed, true);
  await cues([cue]);
  await save('edits.json', [{ ...patch, zh: '可是……', start: 6 }]);
  const [suffix] = (await check()).checks;
  assert.equal(suffix.replaced, 'suffix');
  assert.deepEqual(suffix.expectedMs, [4050, 6940]);
});

test('rejects stale retake sources, invalid spans, wrong text and ambiguous speech windows', async t => {
  const { cues, cue, patch, save, check, asr } = await fixture(t);
  await save('a.json', { ...asr, sha256: 'b'.repeat(64) });
  await assert.rejects(check(), /哈希/);
  await save('a.json', { ...asr, chars: [{ start: 0, end: 1.1 }] });
  await assert.rejects(check(), /超出/);
  await save('a.json', asr);
  await cues([{ ...cue, zh: '不去。' }]);
  await assert.rejects(check(), /文稿/);
  await cues([{ ...cue, zh: patch.zh }]);
  await assert.rejects(check(), /文稿/);
  await cues([{ ...cue, onset: 4.01 }]);
  await assert.rejects(check(), /文稿/);
  await cues([{ ...cue, release: 4.6 }, { ...cue, onset: 4.8 }]);
  await assert.rejects(check(), /单独一条/);
  await cues([cue]);
  await save('edits.json', [patch, patch]);
  await assert.rejects(check(), /重复/);
  await save('edits.json', [{ ...patch, id: '../outside' }]);
  await assert.rejects(check());
});
