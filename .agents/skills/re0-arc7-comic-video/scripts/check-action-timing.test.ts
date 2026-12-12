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

test('54-A includes the frame before contact even when the result is visible at the cut', () => {
  const clip = { fps: 24, shots: [
    { id: '22', startFrame: 7457, endFrame: 7778, words: [{ char: '捶', t: 322.732 }] },
    { id: '26', startFrame: 8757, endFrame: 9034, chars: [{ char: '按', start: 371.978 }, { char: '按', start: 372.218 }] },
  ] };
  const report = checkActionTiming(clip, [
    { id: '22', result: '拳头碰到肩膀', token: '捶', art: '22' },
    { id: '26', result: '指尖碰到额头', token: '按', occurrence: 1, firstFrame: 8757, basis: '第一帧指尖就贴在额头上' },
  ], { parts: [{ id: '22', startFrame: 7457, frames: 321, originals: [['22']] }] });
  assert.deepEqual(report.checks.map(c => c.deltaFrames), [-289, -171]);
  assert.deepEqual(report.frames.filter(f => f.purpose.endsWith('首现前一帧')).map(f => f.frame), [7456, 8756]);
  assert.ok(report.checks.every(c => !('progressIntervals' in c)));
});

const sky = { fps: 24, shots: [{ id: '17', startFrame: 5288, endFrame: 5607,
  words: [{ char: '飞', t: 232.597 }, { char: '龙', t: 232.837 }] }] };
const flight = { id: '17', result: '翼膜完全合焦', token: '飞龙', firstFrame: 5583, basis: '逐帧看最前方飞龙的翼膜' };
const dot = { frame: 5515, label: '远处只有黑点' };
const wings = { frame: 5540, label: '能分辨双翼' };
const focus = { frame: 5583, label: '翼膜清晰' };

test('54-B samples the approach between stages and leaves continuity to visual review', () => {
  const report = checkActionTiming(sky, [{ ...flight, progress: [dot, wings, focus] }]);
  assert.equal(report.timingMatched, true);
  assert.equal(report.visualReview, 'required');
  assert.ok('progressIntervals' in report.checks[0]);
  assert.deepEqual(report.checks[0].progressIntervals, [
    { fromFrame: 5515, toFrame: 5540, frames: 25, seconds: 25 / 24 },
    { fromFrame: 5540, toFrame: 5583, frames: 43, seconds: 43 / 24 },
  ]);
  assert.deepEqual(report.frames.slice(-5).map(f => f.frame), [5515, 5527, 5540, 5561, 5583]);
  assert.ok(report.frames.some(f => f.frame === 5540 && f.purpose.includes(wings.label)));
  const late = checkActionTiming(sky, [{ ...flight, firstFrame: 5584,
    progress: [{ ...dot, frame: 5582 }, { ...wings, frame: 5583 }, { ...focus, frame: 5584 }] }]);
  assert.equal(late.checks[0].deltaFrames, 1);
  assert.equal(late.frames.some(f => f.purpose.includes('中点')), false);
});

test('progress needs an intermediate observation, ordered in-range frames and the measured result', () => {
  const check = (...progress: unknown[]) => checkActionTiming(sky, [{ ...flight, progress }]);
  assert.throws(() => check(dot, focus), /中间状态/);
  assert.throws(() => check(dot, { ...wings, label: '  ' }, focus), /label/);
  assert.throws(() => check({ ...dot, frame: 5287 }, wings, focus), /越界/);
  assert.throws(() => check(dot, { ...wings, frame: 5540.5 }, focus), /frame/);
  assert.throws(() => check(wings, dot, focus), /递增/);
  assert.throws(() => check(dot, dot, focus), /递增/);
  assert.throws(() => check(dot, wings, { ...focus, frame: 5582 }), /末帧/);
});

test('repeated words, manual crop evidence, intended delay and exact frame at non-default fps', () => {
  const clip = { fps: 25, shots: [{ id: '19', startFrame: 0, endFrame: 50,
    words: [...'我爱我爱'].map((char, i) => ({ char, t: [0, .12, 1, 1.04][i] })) }] };
  const drop = { id: '19', result: '第二滴泪', token: '我爱', charIndex: 1, firstFrame: 27, basis: '取自水纹图层首个可见帧' };
  assert.throws(() => checkActionTiming(clip, [drop]), /occurrence/);
  const second = { ...drop, occurrence: 2 };
  assert.equal(checkActionTiming(clip, [second]).checks[0].deltaFrames, 1);
  const atStart = checkActionTiming(clip, [{ ...drop, occurrence: 1, charIndex: 0, firstFrame: 0 }]);
  assert.ok(atStart.frames.every(f => f.frame >= 0));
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
