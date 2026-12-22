import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkSpeechTiming, formatSpeechTiming } from './check-speech-timing.js';

const multi = {
  zh: '来了。', chars: [{ at: 0.58 }, { at: 2.92 }],
  speech: 0.58, last: 2.92, start: 0.5, end: 3.79,
};
const one = { zh: '「嗯？」', chars: [{ at: 426.1261 }], speech: 426.1261, last: 426.1261 };
const source = { shots: [{ id: '01', cues: [multi] }, { id: '38', cues: [one] }] };
const layout = (a: string, b: string) => ({ story: [
  { id: '01', page: 5, cues: [{ zh: multi.zh, spoken: a }] },
  { id: '38', page: 47, cues: [{ zh: one.zh, spoken: b }] },
] });
const onsets = layout('首字起音 00:00.580 / 末字起音 00:02.920', '起音 07:06.126');
const legacy = layout('00:00.580 – 00:02.920', '07:06.126 – 07:06.126');

test('single and multiple character onsets are not speech intervals', () => {
  const result = checkSpeechTiming(source, legacy);
  assert.equal(result.passed, false);
  assert.equal(result.checked, 2);
  assert.deepEqual(result.issues.map(x => [x.shot, x.page, x.expected]), [
    ['01', 5, '首字起音 00:00.580 / 末字起音 00:02.920'], ['38', 47, '起音 07:06.126'],
  ]);
  assert.equal(checkSpeechTiming(source, onsets).passed, true);
  assert.equal(formatSpeechTiming({ chars: [{ at: 59.9999 }] }), '起音 01:00.000');
  assert.equal(checkSpeechTiming(source, layout('00:00.580 – 00:03.790', '起音 07:06.126')).passed, false);
});

test('measured releases enable ranges without taking the end of the subtitle or the last onset', () => {
  const measured = { shots: [
    { id: '01', cues: [{ ...multi, release: 3.0002 }] },
    { id: '38', cues: [{ ...one, release: 426.5557 }] },
  ] };
  assert.equal(checkSpeechTiming(measured, layout('00:00.580 – 00:03.000', '07:06.126-07:06.556')).passed, true);
  assert.equal(checkSpeechTiming(measured, onsets).passed, true);
  assert.equal(checkSpeechTiming(measured, legacy).issues.length, 2);
  assert.equal(checkSpeechTiming(measured, layout('00:03.000 – 00:00.580', '起音 07:06.126')).passed, false);
  assert.throws(() => formatSpeechTiming({ ...multi, release: 2.92 }), /收音/);
  assert.throws(() => formatSpeechTiming({ ...one, release: 426.1262 }), /收音/);
  assert.throws(() => formatSpeechTiming({ ...one, release: 0 }), /收音/);
});

test('rejects reversed or missing character timestamps and mismatched export data', () => {
  assert.throws(() => formatSpeechTiming({ chars: [{ at: 1 }, { at: 0 }] }), /倒序/);
  assert.throws(() => formatSpeechTiming({ chars: [] }));
  const changed = structuredClone(source);
  changed.shots[1].cues[0].chars = [{ at: 2 }];
  assert.throws(() => checkSpeechTiming(changed, onsets), /第 38 镜第 1 句.*早于/);
  const wrong = structuredClone(onsets);
  wrong.story[1].cues[0].zh = '什么？';
  assert.throws(() => checkSpeechTiming(source, wrong), /中文/);
  wrong.story[1].cues = [];
  assert.throws(() => checkSpeechTiming(source, wrong), /分句数/);
  wrong.story.pop();
  assert.throws(() => checkSpeechTiming(source, wrong), /镜数/);
});

test('CLI distinguishes mismatched timings and invalid input without rewriting either file', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'speech-timing-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'timeline.json'), output = path.join(dir, 'shots.json');
  await writeFile(input, JSON.stringify(source));
  await writeFile(output, JSON.stringify(legacy));
  const cli = () => spawnSync(process.execPath, ['--import', 'tsx',
    fileURLToPath(new URL('./check-speech-timing.ts', import.meta.url)), input, output], { encoding: 'utf8' });
  const result = cli();
  assert.equal(result.status, 2, result.stderr);
  assert.equal(JSON.parse(result.stdout).issues.length, 2);
  assert.equal(await readFile(input, 'utf8'), JSON.stringify(source));
  assert.equal(await readFile(output, 'utf8'), JSON.stringify(legacy));
  await writeFile(output, JSON.stringify(onsets));
  assert.equal(cli().status, 0);
  await writeFile(output, '{}');
  assert.equal(cli().status, 1);
});
