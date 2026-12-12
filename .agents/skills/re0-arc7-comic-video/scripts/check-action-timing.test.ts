import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkActionTiming } from './check-action-timing.js';

const shot = {
  id: '22B', startFrame: 8317, endFrame: 8812,
  words: [...'上次这次他捂着'].map((char, i) => ({ char, t: [349.22, 349.7, 356.30, 356.8, 361.58, 361.883, 362.06][i] })),
};
const timing = { fps: 24, shots: [shot] };
const action = { id: shot.id, result: '双手捂眼', token: '捂着', art: '22B' };
const part = { id: shot.id, startFrame: 8317, frames: 495 };
const cuts = [
  { at: 8317 / 24, art: '22' }, { at: 349.22, art: '15' },
  { at: 356.30, art: '22' }, { at: 361.883, art: '22B' },
];
const visuals = { parts: [{ ...part, cuts }] };

test('a full shot showing the result from the start is early even when its cue is aligned', () => {
  const old = { parts: [{ ...part, originals: [['22B', 'hash']] }] };
  const early = checkActionTiming(timing, [action], old);
  assert.equal(early.timingMatched, false);
  assert.equal(early.checks[0].deltaFrames, -369);
  const after = checkActionTiming(timing, [action], visuals);
  assert.equal(after.timingMatched, true);
  assert.equal(after.visualReview, 'required');
  for (const n of [8317, 8382, 8552, 8685, 8686, 8687]) {
    assert.ok(after.frames.some(f => f.frame === n && f.purpose.includes('双手捂眼')));
  }
  assert.ok(after.frames.every(f => f.frame >= 8317 && f.frame < 8812));
});

test('check the earliest disclosure unless an explicit flashback return is planned', () => {
  const now = { ...action, result: '回到现在', token: '这次', art: '22' };
  assert.equal(checkActionTiming(timing, [now], visuals).checks[0].deltaFrames, -235);
  const back = checkActionTiming(timing, [{ ...now, returnFrom: '15' }], visuals);
  assert.equal(back.timingMatched, true);
  assert.equal(back.checks[0].firstFrame, 8552);
});

test('repeated words, manual crop evidence, intended delay and exact frame at non-default fps', () => {
  const clip = { fps: 25, shots: [{ id: '19', startFrame: 0, endFrame: 50,
    words: [...'我爱我爱'].map((char, i) => ({ char, t: [0, .12, 1, 1.04][i] })) }] };
  const drop = { id: '19', result: '第二滴泪', token: '我爱', charIndex: 1, firstFrame: 27, basis: '取自水纹图层首个可见帧' };
  assert.throws(() => checkActionTiming(clip, [drop]), /occurrence/);
  const second = { ...drop, occurrence: 2 };
  assert.equal(checkActionTiming(clip, [second]).checks[0].deltaFrames, 1);
  assert.ok(checkActionTiming(clip, [{ ...second, offsetMs: 40 }]).timingMatched);
  assert.throws(() => checkActionTiming(clip, [{ ...second, basis: undefined }]), /basis/);
  assert.throws(() => checkActionTiming(clip, [{ ...second, firstFrame: 50 }]), /越出/);
  assert.throws(() => checkActionTiming(clip, [{ ...second, charIndex: 2 }]), /charIndex/);
  assert.throws(() => checkActionTiming(clip, [{ ...second, occurrence: 3 }]), /找不到/);
});

test('section 51 binds the spoken trigger in 16B to the independent roof cut in 16', () => {
  const shots = [{ id: '16B', startFrame: 7004, endFrame: 7095,
    chars: [{ char: '裂', start: 291.9803333333333 }, { char: '开', start: 292.1653333333333 }] }];
  const cut = { id: '16B', token: '裂开', result: '切到孩子身后看旧缺口', visualId: '16' };
  const check = (startFrame: number) => checkActionTiming({ fps: 24, shots, visualShots: [
    { id: '15B', startFrame: 6624, endFrame: startFrame }, { id: '16', startFrame, endFrame: 7033 },
  ] }, [cut]);
  assert.equal(check(7008).timingMatched, true);
  assert.equal(check(7004).checks[0].deltaFrames, -4);
  const premature = check(6809);
  assert.equal(premature.checks[0].deltaFrames, -199);
  for (const n of [6808, 6809, 6810, 7007, 7008]) assert.ok(premature.frames.some(f => f.frame === n));
  const { visualId, ...manual } = cut;
  assert.equal(checkActionTiming({ fps: 24, shots }, [{ ...manual, firstFrame: 7008, basis: '实看切入帧' }]).timingMatched, true);
});

test('independent cuts need unique, ordered visuals and unambiguous word times', () => {
  const visual = { id: '22', startFrame: 8317, endFrame: 8812 };
  const cut = { id: '22B', token: '捂着', visualId: '22', result: '捂眼' };
  const clip = { ...timing, visualShots: [visual] };
  assert.throws(() => checkActionTiming(timing, [cut]), /visualShots/);
  assert.throws(() => checkActionTiming(clip, [{ ...cut, visualId: '23' }]), /找不到/);
  assert.throws(() => checkActionTiming(clip, [{ ...cut, art: '22' }]), /选一项/);
  assert.throws(() => checkActionTiming({ ...clip, shots: [{ ...shot, chars: [] }] }, [cut]), /一套/);
  assert.throws(() => checkActionTiming({ ...clip, visualShots: [visual, visual] }, [cut]), /重复/);
  assert.throws(() => checkActionTiming({ ...clip, visualShots: [visual, { ...visual, id: '23' }] }, [cut]), /重叠/);
  assert.throws(() => checkActionTiming({ ...clip, frames: 8812, visualShots: [{ ...visual, endFrame: 8813 }] }, [cut]), /越界/);
});

test('invalid bindings and incomplete or ambiguous visual inputs cannot produce a pass', () => {
  assert.throws(() => checkActionTiming(timing, [], visuals));
  assert.throws(() => checkActionTiming(timing, [{ ...action, token: '不存在' }], visuals), /找不到/);
  assert.throws(() => checkActionTiming(timing, [{ ...action, art: 'other' }], visuals), /未使用/);
  assert.throws(() => checkActionTiming(timing, [action], { parts: [{ ...part, frames: 494 }] }), /帧范围/);
  assert.throws(() => checkActionTiming(timing, [action], { parts: [{ ...part, originals: [['22'], ['22B']] }] }), /用图顺序/);
  assert.throws(() => checkActionTiming(timing, [action], { parts: [{ ...part, cuts: cuts.slice(1) }] }), /切点/);
  assert.throws(() => checkActionTiming(timing, [action], { parts: [{ ...part, cuts: [...cuts, cuts[1]] }] }), /切点/);
  assert.throws(() => checkActionTiming({ ...timing, shots: [shot, shot] }, [action], visuals), /重复/);
});

test('rejects mixed versions and word times that spill into the preceding shot before rounding', () => {
  const current = { ...timing, frames: shot.endFrame };
  assert.throws(() => checkActionTiming(current, [action], { ...visuals, fps: 25 }), /帧率/);
  assert.throws(() => checkActionTiming(current, [action], { ...visuals, frames: current.frames + 1 }), /总帧数/);
  assert.throws(() => checkActionTiming({ ...current, frames: current.frames - 1 }, [action], visuals), /越界/);
  const overlap = { ...shot, id: '23', startFrame: shot.endFrame - 1 };
  assert.throws(() => checkActionTiming({ ...timing, shots: [shot, overlap] }, [action], visuals), /重叠/);
  const early = { ...shot, words: [{ char: '捂', t: (shot.startFrame - 0.25) / 24 }] };
  assert.throws(() => checkActionTiming({ ...timing, shots: [early] }, [{ ...action, token: '捂', art: '22' }], visuals), /越出/);
});
