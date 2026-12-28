import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkCueTiming } from './check-cue-timing.js';

// Two excerpts from section 88, keeping the local cue frames and joining the shots.
const cue = (start: number, end: number, zh: string, en: string) => ({ start: start / 24, end: end / 24, zh, en });
const setup = { id: '24', frame: 0, count: 303, cues: [
  cue(103, 155, '松手。', 'Let go.'),
  cue(155, 199, '扯坏了，我可没衣服换。', 'Tear it and I’ll have nothing to wear.'),
  cue(205, 239, '那就再穿女装嘛！', 'Then put on a dress again!'),
] };
const turn = { id: '31', frame: 303, count: 329, cues: [
  cue(135, 199, '我们就输了。', 'We lose.'),
  cue(206, 259, '反过来，只要他俩平安，', 'But as long as those two are safe,'),
] };
const timeline = { fps: 24, frames: 632, shots: [setup, turn] };
const rows = [
  '24\t103\t155\t松手。\tLet go.',
  '24\t155\t199\t扯坏了，我可没衣服换。\tTear it and I’ll have nothing to wear.',
  '24\t205\t239\t那就再穿女装嘛！\tThen put on a dress again!',
  '31\t438\t502\t我们就输了。\tWe lose.',
  '31\t509\t562\t反过来，只要他俩平安，\tBut as long as those two are safe,',
];
const tsv = rows.join('\n');

function invalid(input: unknown, table: string) {
  const result = checkCueTiming(input, table);
  assert.equal(result.passed, false);
  assert.ok(result.issues.length > 0);
}

test('matches global frames, accepts touching cues and reports the six- and seven-frame pauses', () => {
  const result = checkCueTiming(timeline, tsv);
  assert.equal(result.passed, true, result.issues.join('\n'));
  assert.equal(result.checked, 5);
  assert.deepEqual(result.gaps.map(g => g.gapFrames), [0, 6, 7]);
  assert.equal(checkCueTiming(timeline, '\uFEFF' + rows.join('\r\n') + '\r\n').passed, true);
  assert.deepEqual(result.gaps.filter(g => g.gapFrames > 0).map(g => [g.id, g.afterCue, g.gapFrames]),
    [['24', 2, 6], ['31', 1, 7]]);
});

test('rejects an old table after a retake and local frames exported as global frames', () => {
  const retake = { ...setup, cues: [...setup.cues.slice(0, 2), { ...setup.cues[2], start: 206 / 24 }] };
  invalid({ ...timeline, shots: [retake, turn] }, tsv);
  invalid(timeline, tsv.replace('438\t502', '135\t199').replace('509\t562', '206\t259'));
});

test('rejects changes in either language, reordered, missing, extra or malformed rows', () => {
  for (const table of [
    tsv.replace('松手', '放手'), tsv.replace('We lose.', 'We win.'),
    [rows[1], rows[0], ...rows.slice(2)].join('\n'), rows.slice(1).join('\n'),
    [...rows, rows[4]].join('\n'), '', tsv.replace('\tLet go.', ''), tsv.replace('103', '103x'),
  ]) invalid(timeline, table);
});

test('reports missing fields, duplicate shots and invalid intervals even if the table agrees', () => {
  for (const input of [null, {}, { ...timeline, fps: 0 }, { ...timeline, frames: 631 }, { ...timeline, shots: [setup, {}] }])
    invalid(input, tsv);
  invalid({ ...timeline, shots: [setup, { ...turn, id: '24' }] }, tsv.replace(/^31\t/gm, '24\t'));
  invalid({ ...timeline, shots: [turn, setup] }, [...rows.slice(3), ...rows.slice(0, 3)].join('\n'));
  for (const [index, end] of [[0, 103], [0, 156], [2, 304]]) {
    const shot = structuredClone(setup);
    const oldEnd = shot.cues[index].end * 24;
    shot.cues[index].end = end / 24;
    invalid({ ...timeline, shots: [shot, turn] }, tsv.replace('\t' + oldEnd + '\t', '\t' + end + '\t'));
  }
});
