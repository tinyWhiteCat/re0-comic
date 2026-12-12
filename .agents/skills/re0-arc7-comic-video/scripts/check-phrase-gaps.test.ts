import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPhraseGaps } from './check-phrase-gaps.js';

const chars = [
  { char: '昴', start: 246.72033333333334, end: 247.14033333333333 },
  { char: '越', start: 247.44033333333334, end: 247.57533333333333 },
  { char: '看', start: 247.57533333333333, end: 247.75533333333334 },
  { char: '越', start: 247.75533333333334, end: 247.99533333333335 },
  { char: '怕', start: 247.99533333333335, end: 248.24033333333335 },
];
const phrase = '昴越看越怕';
const timing = { shots: [{ id: '14', chars }] };

test('checks the gap from the actual end, without counting the length of a name', () => {
  const before = checkPhraseGaps(timing, '14', phrase, 120);
  assert.equal(before.overLimit, true);
  assert.deepEqual(before.checks[0].gaps.map(g => g.gapMs), [300, 0, 0, 0]);
  const fixed = chars.map((w, i) => i ? { ...w, start: w.start - .27, end: w.end - .27 } : w);
  const after = checkPhraseGaps({ shots: [{ id: '14', chars: fixed }] }, '14', phrase, 30);
  assert.equal(after.checks[0].gaps[0].gapMs, 30);
  assert.equal(after.overLimit, false);
  assert.equal(after.listeningReview, 'required');
});

test('checks every occurrence in one shot while excluding the pause between phrases', () => {
  const words = [...'越怕越怕'].map((char, i) => ({ char, t: [0, .12, 2, 2.3][i], end: [.1, .3, 2.1, 2.45][i] }));
  const input = { shots: [{ id: '13' }, { id: '14', words }] };
  const result = checkPhraseGaps(input, '14', '越怕', 100);
  assert.deepEqual(result.checks.map(c => [c.charIndex, c.gaps[0].gapMs]), [[0, 20], [2, 200]]);
  assert.equal(result.overLimit, true);
  assert.equal(checkPhraseGaps(input, '14', '越怕', 200).overLimit, false);
});

test('missing end times, invalid intervals and ambiguous records cannot pass', () => {
  const check = (data: object) => checkPhraseGaps({ shots: [{ id: '14', ...data }] }, '14', phrase, 100);
  assert.throws(() => check({ words: chars.map(({ char, start }) => ({ char, t: start })) }), /字尾 end/);
  assert.throws(() => check({ chars, words: [] }), /一套/);
  assert.throws(() => check({ chars: [...chars].reverse() }), /倒序/);
  assert.throws(() => check({ chars: [{ ...chars[0], end: 247.5 }, ...chars.slice(1)] }), /重叠/);
  assert.throws(() => check({ chars: [{ ...chars[0], end: chars[0].start }, ...chars.slice(1)] }), /时长/);
});

test('rejects missing phrases, missing or duplicate shots and invalid limits', () => {
  assert.throws(() => checkPhraseGaps(timing, '14', '昴很怕', 100), /找不到/);
  assert.throws(() => checkPhraseGaps(timing, '14', '昴', 100), /两个字/);
  assert.throws(() => checkPhraseGaps(timing, '15', phrase, 100), /缺失/);
  assert.throws(() => checkPhraseGaps({ shots: [...timing.shots, ...timing.shots] }, '14', phrase, 100), /重复/);
  for (const ms of [-1, Infinity, NaN]) assert.throws(() => checkPhraseGaps(timing, '14', phrase, ms), /上限/);
});
