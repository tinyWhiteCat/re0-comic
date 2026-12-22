import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkActionTiming, summarizeFoleySources } from './check-action-timing.js';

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
  assert.ok(!('unboundFoley' in after));
  assert.equal(after.visualReview, 'required');
  for (const n of [8317, 8382, 8552, 8685, 8686, 8687]) {
    assert.ok(after.frames.some(f => f.frame === n && f.purpose.includes('双手捂眼')));
  }
  assert.ok(after.frames.every(f => f.frame !== undefined && f.frame >= 8317 && f.frame < 8812));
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
  assert.ok(atStart.frames.every(f => f.frame !== undefined && f.frame >= 0));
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

function documentedInputs() {
  const doc = readFileSync(new URL('../references/production-pipeline.md', import.meta.url), 'utf8');
  const inputs = new Map(Array.from(doc.matchAll(/^`([^`\n]+\.json)`\n\n```json\n([\s\S]*?)\n```/gm),
    ([, file, json]) => [file, JSON.parse(json)] as const));
  return { doc, inputs };
}

test('67 catches an early reach inside the previous shot even when the grab and foley agree', () => {
  const { inputs } = documentedInputs();
  const clip = inputs.get('跨镜词位.json');
  const [earlyReach, contact] = inputs.get('跨镜动作.json');
  const grab = { ...contact, foley: [{ id: 'pat' }] };
  const fx = { fps: 24, events: [{ id: 'pat', track: 'effects', first: 10234 / 24 }] };
  // The first visible pose precedes the V2 animation marker by six frames.
  const old = checkActionTiming(clip, [earlyReach, grab], undefined, fx);
  assert.equal(old.timingMatched, false);
  assert.equal(old.foleyChecks?.[0].matched, true);
  assert.deepEqual(old.checks.map(c => [c.targetFrame, c.deltaFrames]), [[10218, -140], [10234, 0]]);
  for (const n of [10077, 10078, 10079, 10160, 10161, 10217, 10218, 10226, 10233, 10234]) {
    assert.ok(old.frames.some(f => f.frame === n));
  }
  const fixed = checkActionTiming(clip, [
    { ...earlyReach, firstFrameShotId: undefined, firstFrame: 10218, basis: '「吧」收音后起手。第 10217 帧垂手，下一帧屈肘。' },
    grab,
  ], undefined, fx);
  assert.equal(fixed.timingMatched, true);
  assert.equal(fixed.visualReview, 'required');
});

test('cross-shot measurements keep the planned cue and observed frames within their own spans', () => {
  const clip = { fps: 24, shots: [
    { id: 'A', startFrame: 0, endFrame: 24, words: [{ char: '抓', t: 0.5 }] },
    { id: 'B', startFrame: 24, endFrame: 48 },
  ] };
  const measured = { id: 'A', token: '抓', result: '抓住', firstFrameShotId: 'B', firstFrame: 26, basis: '实看指尖' };
  const check = (fields: object) => checkActionTiming(clip, [{ ...measured, ...fields }]);
  const progress = [{ frame: 24, label: '抬手' }, { frame: 25, label: '靠近' }, { frame: 26, label: '接触' }];
  const late = check({ progress });
  assert.equal(late.checks[0].deltaFrames, 14);
  assert.equal(late.timingMatched, false);
  assert.ok(late.frames.some(f => f.frame === 25 && f.purpose.includes('靠近')));
  assert.throws(() => check({ firstFrameShotId: undefined }), /越出/);
  assert.throws(() => check({ firstFrameShotId: 'C' }), /找不到/);
  assert.throws(() => check({ firstFrame: 23 }), /越出/);
  assert.throws(() => check({ firstFrame: 48 }), /越出/);
  assert.throws(() => check({ firstFrame: undefined, art: 'B' }), /firstFrameShotId/);
  assert.throws(() => check({ firstFrame: undefined, visualId: 'B' }), /firstFrameShotId/);
  assert.throws(() => check({ progress: [{ frame: 23, label: '抬手' }, ...progress.slice(1)] }), /越界/);
  assert.throws(() => check({ offsetMs: 500 }), /越出本镜/);
});

test('68 checks the answer stays on screen through the specified word, not just its entry', () => {
  const shots = [{ id: '13', startFrame: 2887, endFrame: 3169, chars: [
    { char: '总', start: 127.976 }, { char: '督', start: 128.229 },
    { char: '无', start: 130.969 }, { char: '关', start: 131.189 }, { char: '联', start: 131.389 },
  ] }];
  const entry = { id: '13', token: '总督', visualId: '13B', result: '总督回答', offsetMs: -46, basis: '随字幕切入' };
  const plan = { ...entry, holdThrough: { token: '无关联' } };
  const clip = (endFrame: number, startFrame = 3071) => ({ fps: 24, frames: 3169, shots,
    visualShots: [{ id: '13B', startFrame, endFrame }] });
  const correct = checkActionTiming(clip(3169), [plan]);
  assert.ok(correct.timingMatched);
  assert.deepEqual(correct.checks[0].holdCheck, {
    tokenStartFrame: 3144, targetFrame: 3154, startFrame: 3071, endFrame: 3169, matched: true,
  });
  for (const f of [3070, 3071, 3112, 3144, 3154, 3168]) assert.ok(correct.frames.some(s => s.frame === f));
  assert.ok(correct.frames.every(s => s.frame! < 3169));
  const short = checkActionTiming(clip(3154), [plan]);
  assert.equal(short.checks[0].deltaFrames, 0);
  assert.equal(short.checks[0].holdCheck?.matched, false);
  assert.equal(short.timingMatched, false);
  assert.ok(short.frames.some(s => s.frame === 3153));
  assert.ok(checkActionTiming(clip(3155), [plan]).timingMatched);
  assert.equal(checkActionTiming(clip(3169, 3155), [plan]).checks[0].holdCheck?.matched, false);
  assert.equal(checkActionTiming(clip(3072), [plan]).timingMatched, false);
  const legacy = checkActionTiming(clip(3072), [entry]);
  assert.ok(legacy.timingMatched);
  assert.ok(!('holdCheck' in legacy.checks[0]));
  assert.throws(() => checkActionTiming({ fps: 24, shots }, [plan]), /找不到画面段/);
});

test('holdThrough resolves a local word independently of the entry and rejects ambiguous or reversed plans', () => {
  const shots = [{ id: 'A', startFrame: 5, endFrame: 30,
    words: [...'前问答问答后'].map((char, i) => ({ char, t: [4.9, 5, 10, 21, 24, 29.5][i]! / 25 })) }];
  const clip = { fps: 25, shots, visualShots: [{ id: 'B', startFrame: 10, endFrame: 22 }] };
  const entry = { id: 'A', token: '问答', occurrence: 1, charIndex: 1, result: '回答', visualId: 'B' };
  const check = (holdThrough: unknown) => checkActionTiming(clip, [{ ...entry, holdThrough }]);
  const repeated = { token: '问答', occurrence: 2 };
  assert.equal(check(repeated).timingMatched, false);
  assert.ok(check({ ...repeated, charIndex: 0 }).timingMatched);
  assert.ok(check({ token: '问答', occurrence: 1 }).timingMatched);
  assert.throws(() => check({ token: '问答' }), /occurrence/);
  assert.throws(() => check({ ...repeated, charIndex: 2 }), /charIndex/);
  assert.throws(() => check({ token: '问', occurrence: 1 }), /早于计划/);
  for (const token of ['前', '后']) assert.throws(() => check({ token }), /越出本镜/);
  assert.throws(() => check({ token: '缺' }), /找不到/);
  assert.throws(() => check({ ...repeated, offsetMs: 1 }), /offsetMs/);
  assert.throws(() => checkActionTiming(clip, [{ ...entry, visualId: undefined, firstFrame: 10,
    basis: '实看首帧', holdThrough: repeated }]), /需要 visualId/);
});

test('independent cuts need unique, ordered visuals and unambiguous word times', () => {
  const visual = { id: '22', startFrame: 8317, endFrame: 8812 };
  const cut = { id: '22B', token: '捂着', visualId: '22', result: '捂眼' };
  const clip = { ...timing, visualShots: [visual] };
  assert.throws(() => checkActionTiming(timing, [cut]), /visualShots/);
  assert.throws(() => checkActionTiming(clip, [{ ...cut, visualId: '23' }]), /找不到/);
  assert.throws(() => checkActionTiming(clip, [{ ...cut, art: '22' }]), /选一项/);
  assert.throws(() => checkActionTiming(clip, [{ ...cut, offsetMs: -20000, basis: '词位落到上段' }]), /越出本镜/);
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

// The excerpt omits the shots after the smoke cut. The old sound event extends into them.
const pipeClip = { fps: 24, frames: 8813, shots: [
  { id: '17', startFrame: 3672, endFrame: 3740, words: [{ char: '抽', t: 3695 / 24 }] },
  { id: '17B', startFrame: 3740, endFrame: 3843, words: [{ char: '吐', t: 3807 / 24 }] },
] };
const draw = { id: '17', token: '抽', result: '抽出烟管', firstFrame: 3695, basis: '烟管露出衣襟', foley: [{ id: 'F24' }] };
const breath = { id: '17B', token: '吐', result: '唇边见烟', firstFrame: 3807, basis: '第一缕烟', foley: [{ id: 'F27' }],
  followThrough: [{ frame: 3815, label: '烟到城上', foley: [{ id: 'F28' }] }] };
const sound = (...events: unknown[]) => ({ fps: 24, events });
const drawEvent = { track: 'effects', id: 'F24', frame: 3695, at: 3695 / 24, first: 153.958271 };

test('56-A checks measured sound against the visible action even when the schedule and spoken cues agree', () => {
  const check = (pipe: number, lips: number, sky: number) => checkActionTiming(pipeClip, [draw, breath], undefined, sound(
    { ...drawEvent, first: pipe }, { track: 'effects', id: 'F27', first: lips }, { track: 'effects', id: 'F28', first: sky }));
  const late = check(154.28987, 158.71713, 160.64144);
  assert.ok(late.checks.every(c => c.deltaFrames === 0));
  assert.equal(late.timingMatched, false);
  assert.deepEqual(late.foleyChecks?.map(c => [c.contactFrame, c.deltaMs, c.matched]),
    [[3695, 331.537, false], [3807, 92.13, false], [3815, 1683.107, false]]);
  const fixed = check(drawEvent.first, 158.625, 158.958333);
  assert.equal(fixed.timingMatched, true);
  assert.deepEqual(fixed.unboundFoley, []);
  assert.equal(fixed.listeningReview, 'required');
  assert.equal(fixed.foleyChecks?.[0].deltaMs, -0.062);
});

test('a partial action check lists unbound effects without changing the timing verdict', () => {
  const report = checkActionTiming(pipeClip, [breath], undefined, sound(
    drawEvent, { track: 'music', id: 'intro' }, { track: 'effects', id: 'F27', first: 3807 / 24 },
    { track: 'effects', id: 'F25', start: 154 }, { track: 'ambience', id: 'wind' },
    { track: 'effects', id: 'F28', first: 3815 / 24 }, { track: 'effects', id: 'F01', first: 0 }));
  assert.equal(report.timingMatched, true);
  assert.equal(report.listeningReview, 'required');
  assert.deepEqual(report.unboundFoley, [
    { id: 'F24', first: drawEvent.first }, { id: 'F25', first: null }, { id: 'F01', first: 0 },
  ]);
});

test('60 checks the measured end of ringing at the visual cut independently of onset and other sounds', () => {
  const clip = { fps: 24, frames: 4250, shots: [
    { id: '12', startFrame: 3833, endFrame: 4010, words: [{ char: '炸', t: 3901 / 24 }] },
  ], visualShots: [{ id: '13', startFrame: 4003, endFrame: 4250 }] };
  const cut = 4003 / 24;
  const beat = { id: '12', token: '炸', result: '冲击', firstFrame: 3901, basis: '爆心扩张',
    foley: [{ id: 'blast' }], followThrough: [
      { frame: 3913, label: '白光吞没画面', foley: [{ id: 'ring', stopBeforeVisualId: '13' }] },
    ] };
  const check = (last: number, first = 3913 / 24) => checkActionTiming(clip, [beat], undefined, sound(
    { track: 'effects', id: 'blast', first: 3901 / 24, last: cut + 1 },
    { track: 'effects', id: 'ring', first, last, end: cut }));
  const spill = check(cut + 1 / 48_000);
  assert.equal(spill.timingMatched, false);
  assert.equal(spill.foleyChecks?.[0].matched, true);
  assert.ok(!('stop' in spill.foleyChecks![0]));
  assert.equal(spill.foleyChecks?.[1].matched, false);
  assert.deepEqual(spill.foleyChecks?.[1].stop, { visualId: '13', cutFrame: 4003, last: cut + 1 / 48_000,
    deltaMs: 0.021, matched: false });
  assert.deepEqual(spill.frames.filter(f => f.purpose.includes('收声切点')).map(f => f.frame), [4002, 4003]);
  assert.equal(check(cut).timingMatched, false);
  assert.equal(check(cut - 1 / 48_000).timingMatched, true);
  const lateOnset = check(cut - 0.01, 3914 / 24);
  assert.equal(lateOnset.foleyChecks?.[1].stop?.matched, true);
  assert.equal(lateOnset.timingMatched, false);
});

test('64 checks the first appearance of the throwers, even before a correctly timed return from the fangs', () => {
  const clip = { fps: 24, shots: [{ id: '35', startFrame: 8684, endFrame: 8917,
    words: [{ char: '赫', t: 368.0243333333333 }] }] };
  const firstLook = { id: '35', token: '赫', result: '传剑两人首次入画', art: 'arena' };
  const check = (opening: [number, string][]) => checkActionTiming(clip, [firstLook], {
    parts: [{ id: '35', startFrame: 8684, frames: 233, cuts: [
      ...opening.map(([n, art]) => ({ at: n / 24, art })),
      { at: 8757 / 24, art: 'eyes-closed' }, { at: 8808 / 24, art: 'eyes-open' }, { at: 8833 / 24, art: 'arena' },
    ] }],
  });
  const early = check([[8684, 'arena'], [8728, 'fangs']]);
  assert.equal(early.timingMatched, false);
  assert.equal(early.checks[0].deltaFrames, 8684 - 8833);
  for (const n of [8684, 8728, 8833]) assert.ok(early.frames.some(f => f.frame === n));
  assert.equal(check([[8684, 'fangs']]).timingMatched, true);
});

test('64 separates the swing, release and catch even when both foley cues are right', () => {
  const doc = readFileSync(new URL('../references/production-pipeline.md', import.meta.url), 'utf8');
  const example = doc.match(/`抛接动作\.json`\n\n```json\n([\s\S]*?)\n```/);
  assert.ok(example);
  const [action] = JSON.parse(example[1]);
  const clip = { fps: 24, shots: [{ id: '35', startFrame: 8684, endFrame: 8917,
    words: [{ char: '扔', t: 369.1993333333333 }] }] };
  const mix = sound({ track: 'effects', id: 'F35-01', first: 369.2089375 },
    { track: 'effects', id: 'F35-02', first: 369.70845833333334 });
  const check = () => checkActionTiming(clip, [action], undefined, mix);
  const report = check();
  assert.ok(report.timingMatched);
  assert.equal(report.visualReview, 'required');
  assert.deepEqual(report.checks[0].followThroughIntervals, [
    { fromLabel: '持剑挥臂', toLabel: '松手', fromFrame: 8861, toFrame: 8866, frames: 5, seconds: 5 / 24,
      expectedFrames: 5, deltaFrames: 0 },
    { fromLabel: '松手', toLabel: '握紧', fromFrame: 8866, toFrame: 8873, frames: 7, seconds: 7 / 24,
      expectedFrames: 7, deltaFrames: 0 },
  ]);
  assert.deepEqual(report.frames.filter(r => r.frame === undefined), [
    { startFrame: 8865, endFrame: 8875, purpose: '35 持剑挥臂 · 松手到握紧逐帧检查' },
  ]);
  action.followThrough[0].frame = 8863;
  const early = check();
  assert.ok(early.foleyChecks?.every(f => f.matched));
  assert.equal(early.checks[0].deltaFrames, 0);
  assert.deepEqual(early.checks[0].followThroughIntervals?.map(i => i.deltaFrames), [-3, 3]);
  assert.equal(early.timingMatched, false);
});

test('follow-through review can span a cut, clips at both ends and has no default speed limit', () => {
  const clip = { fps: 25, frames: 13, shots: [
    { id: 'A', startFrame: 0, endFrame: 5, words: [{ char: '扔', t: 0 }] },
    { id: 'B', startFrame: 5, endFrame: 13 },
  ] };
  const check = (extra: object) => checkActionTiming(clip, [{
    id: 'A', token: '扔', result: '松手', firstFrame: 0, basis: '手指张开',
    followThrough: [{ frame: 12, label: '落地', ...extra }],
  }]);
  const report = check({ reviewAllFrames: true });
  assert.ok(report.timingMatched);
  assert.deepEqual(report.checks[0].followThroughIntervals, [
    { fromLabel: '松手', toLabel: '落地', fromFrame: 0, toFrame: 12, frames: 12, seconds: 12 / 25 },
  ]);
  assert.deepEqual(report.frames.find(r => r.frame === undefined),
    { startFrame: 0, endFrame: 13, purpose: 'A 松手 · 松手到落地逐帧检查' });
  assert.ok(check({}).frames.every(r => r.frame !== undefined));
  assert.equal(check({ expectedFrames: 7 }).timingMatched, false);
  for (const value of [0, -1, 2.5, '7']) assert.throws(() => check({ expectedFrames: value }), /expectedFrames/);
  assert.throws(() => check({ reviewAllFrames: 1 }), /reviewAllFrames/);
});

test('a requested cutoff needs a later visual cut and the timed event’s last active sample', () => {
  const check = (last: unknown, cutFrame = 3740, id = '17B') => checkActionTiming({
    ...pipeClip, visualShots: [{ id: '17B', startFrame: cutFrame, endFrame: 3843 }],
  }, [{ ...draw, foley: [{ id: drawEvent.id, stopBeforeVisualId: id }] }], undefined,
  sound({ ...drawEvent, end: 154, last }));
  assert.equal(check(154).timingMatched, true);
  assert.throws(() => check(154, 3740, '17'), /visualShots/);
  assert.throws(() => check(154, 3695), /晚于计划起声/);
  for (const last of [undefined, null, '154', NaN, Infinity, 153, pipeClip.frames / pipeClip.fps]) {
    assert.throws(() => check(last), /last/);
  }
});

test('56-A samples all three arrivals across narration boundaries and the intervening motion', () => {
  const clip = { fps: 24, frames: 2530, shots: [
    { id: '12', startFrame: 2410, endFrame: 2457, words: [{ char: '瞬', t: 2432 / 24 }] },
  ] };
  const jump = { id: '12', token: '瞬', result: '第一次显形', firstFrame: 2432, basis: '屋脊上' };
  const check = (...frames: number[]) => checkActionTiming(clip, [{ ...jump,
    followThrough: frames.map((frame, i) => ({ frame, label: '落点' + (i + 2) })) }]);
  const report = check(2489, 2526);
  assert.deepEqual(report.frames.slice(-8).map(s => s.frame), [2460, 2488, 2489, 2490, 2507, 2525, 2526, 2527]);
  assert.equal(report.frames.at(-2)?.purpose.includes('落点3'), true);
  assert.ok(check(2529).frames.every(s => s.frame !== undefined && s.frame < 2530));
  assert.throws(() => check(2432), /递增/);
  assert.throws(() => check(2489, 2488), /递增/);
  assert.throws(() => check(2530), /越界/);
});

test('moving the setup earlier keeps the tile impact with the landing and allows a documented lead-in', () => {
  const cut = { fps: 24, shots: [{ id: '27', startFrame: 6006, endFrame: 6038, words: [{ char: '跳', t: 250.9175 }] }] };
  const jump = { id: '27', token: '跳', result: '落脚', firstFrame: 6023, basis: '靴底触瓦',
    progress: [{ frame: 6006, label: '全景' }, { frame: 6015, label: '腾空' }, { frame: 6023, label: '落地' }] };
  const check = (lead: unknown) => checkActionTiming(cut, [{ ...jump, foley: [{ id: 'tile' }, lead] }], undefined,
    sound({ id: 'tile', track: 'effects', first: 250.95756 }, { id: 'air', track: 'effects', first: 6023 / 24 - 0.1 }));
  assert.equal(check({ id: 'air' }).timingMatched, false);
  assert.throws(() => check({ id: 'air', offsetMs: -100 }), /basis/);
  assert.ok(check({ id: 'air', offsetMs: -100, basis: '落脚前的破空声' }).timingMatched);
});

test('missing sound evidence or ambiguous bindings cannot silently pass a timing check', () => {
  const check = (plan: unknown, action: unknown = draw) => checkActionTiming(pipeClip, [action], undefined, plan);
  assert.throws(() => check(undefined), /--sound-plan/);
  assert.throws(() => check({ ...sound(drawEvent), fps: 25 }), /帧率/);
  const full = { ...pipeClip, frames: 3900 };
  assert.throws(() => checkActionTiming(full, [draw], undefined, { ...sound(drawEvent), duration: 160 }), /时长/);
  assert.throws(() => checkActionTiming(full, [draw], undefined, sound({ ...drawEvent, first: 3900 / 24 })), /越出全片/);
  assert.throws(() => check(sound(drawEvent, drawEvent)), /编号重复/);
  assert.throws(() => check(sound({ ...drawEvent, track: 'music' })), /找不到拟音/);
  assert.throws(() => check(sound({ ...drawEvent, first: undefined })), /实测/);
  assert.throws(() => check(sound(drawEvent), { ...draw, foley: undefined }), /没有绑定/);
  assert.throws(() => check(sound(drawEvent), { ...draw, followThrough: [{ frame: 3700, label: '点火', foley: draw.foley }] }), /重复绑定/);
  const at = (frames: number) => check(sound({ ...drawEvent, first: (3695 + frames) / 24 })).timingMatched;
  assert.ok(at(0.5) && at(-0.5));
  assert.ok(!at(0.51) && !at(-0.51));
});

test('sound duration bounds scheduled and measured onsets even without explicit frame totals', () => {
  const clip = { fps: 24, shots: [{ id: '1', startFrame: 0, endFrame: 24, words: [{ char: '闪', t: 23 / 24 }] }] };
  const check = (first: number, offsetMs: number, duration?: number) => checkActionTiming(clip, [{
    id: '1', token: '闪', result: '闪光', firstFrame: 23, basis: '末帧亮起',
    foley: [{ id: 'ping', offsetMs, basis: '有意延后' }],
  }], undefined, { ...sound({ track: 'effects', id: 'ping', first }), duration });
  assert.throws(() => check(23 / 24 + 1, 1000, 1), /越出全片/);
  assert.throws(() => check(1, 0, 1), /越出全片/);
  assert.throws(() => check(1, 0), /越出全片/);
  assert.throws(() => check(0.9999, 0, 0.9998), /越出全片/);
  assert.throws(() => check(0.2, 0, 0.5), /配音段帧范围/);
  assert.ok(check(23 / 24, 0, 1).timingMatched);
  assert.ok(check(23 / 24 + 1, 1000, 2).timingMatched);
});

test('the documented three-arrival example runs with the published inputs and command order', () => {
  const { doc, inputs } = documentedInputs();
  const command = doc.match(/check-action-timing\.ts" (\S+) (\S+) (\S+) --sound-plan (\S+) >/);
  assert.ok(command);
  const [words, actions, cuts, audio] = command.slice(1).map(file => {
    assert.ok(inputs.has(file), 'Missing example input ' + file);
    return inputs.get(file);
  });
  const report = checkActionTiming(words, actions, cuts, audio);
  assert.equal(report.timingMatched, true);
  assert.deepEqual(report.foleyChecks?.map(c => [c.id, c.contactFrame]), [['F15', 2432], ['F17', 2489], ['F19', 2526]]);
});

test('source reuse groups numeric and text file IDs for audition, without scoring unrelated tracks or synthesized effects', () => {
  const cloth = Array.from({ length: 19 }, (_, i) => ({ id: 'F' + i, track: 'effects', file: i ? 1898 : '1898' }));
  const plan = sound(...cloth, { ...drawEvent, file: 'solo' }, { track: 'music', file: 1898 },
    { track: 'effects', id: 's1' }, { track: 'effects', id: 's2' });
  const reuse = summarizeFoleySources(plan);
  assert.deepEqual(reuse.sourceReuse, [{ file: '1898', count: 19, ids: cloth.map(e => e.id) }]);
  assert.ok(!('timingMatched' in reuse));
  assert.equal(checkActionTiming(pipeClip, [draw], undefined, plan).timingMatched, true);
});

test('CLI includes the sound plan hash even without a visual manifest and distinguishes mismatches from bad input', t => {
  const dir = mkdtempSync(join(tmpdir(), 'action-timing-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const script = fileURLToPath(new URL('./check-action-timing.ts', import.meta.url));
  const cli = (...args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', script, ...args], { encoding: 'utf8' });
  const audio = sound({ ...drawEvent, first: 154.28987 });
  const [words, plan, mix] = [pipeClip, [draw], audio].map((data, i) => {
    const file = join(dir, i + '.json');
    writeFileSync(file, JSON.stringify(data));
    return file;
  });
  const result = cli(words, plan, '--sound-plan', mix);
  assert.equal(result.status, 2, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).inputs.at(-1), { file: mix, sha256: createHash('sha256').update(JSON.stringify(audio)).digest('hex') });
  assert.equal(cli(words, plan).status, 1);
  assert.deepEqual(JSON.parse(cli('--list-reuse', mix).stdout), summarizeFoleySources(audio));
});

test('57-A flags an unlisted change of shot size and checks its delay separately from the following impact', () => {
  const clip = { fps: 24, shots: [{ id: '29A', startFrame: 6779, endFrame: 6850, words: [
    { char: '一', t: 282.490521 }, { char: '截', t: 282.65 }, { char: '横', t: 284.370521 },
  ] }] };
  const cut = (frame: number, art: string) => ({ frame, at: frame / 24, art });
  const scene = (at: number) => ({ parts: [
    { id: '28', startFrame: 6700, frames: 79, originals: [['near', 'hash']] },
    { id: '29A', startFrame: 6779, frames: 71, cuts: [
      ...(at > 6779 ? [cut(6779, 'near')] : []), cut(at, 'wide'), cut(6826, 'wall'),
    ] },
  ] });
  const wide = { id: '29A', token: '一截', art: 'wide', result: '拉远', offsetMs: 23 * 1000 / 24,
    basis: '旧切点 6779 比词位早一帧，按要求把切点延后 24 帧' };
  const wall = { id: '29A', token: '横', art: 'wall', result: '城墙入画', offsetMs: 1000 / 24,
    basis: '保留横扫晚一帧入画', foley: [{ id: 'wall' }] };
  const audio = sound({ id: 'wall', track: 'effects', first: 6826 / 24 });
  const partial = checkActionTiming(clip, [wall], scene(6803), audio);
  assert.equal(partial.timingMatched, true);
  assert.deepEqual(partial.heldCuts, [{ id: '29A', previousId: '28', startFrame: 6779,
    firstChangeFrame: 6803, heldFrames: 24, listed: false }]);
  assert.deepEqual(partial.frames.filter(f => f.purpose.includes('待核')).map(f => f.frame), [6802, 6803, 6804]);
  const complete = checkActionTiming(clip, [wide, wall], scene(6803), audio);
  assert.equal(complete.heldCuts[0].listed, true);
  assert.ok(complete.timingMatched);
  const early = checkActionTiming(clip, [wide, wall], scene(6779), audio);
  assert.equal(early.timingMatched, false);
  assert.deepEqual(early.checks.map(c => c.deltaFrames), [-24, 0]);
  assert.equal(early.foleyChecks?.[0].matched, true);
  const inconsistent = scene(6803);
  inconsistent.parts[1].cuts![1].frame = 6779;
  const conflict = checkActionTiming(clip, [wide, wall], inconsistent, audio);
  assert.equal(conflict.timingMatched, false);
  assert.deepEqual(conflict.cutConflicts, [{ id: '29A', art: 'wide', declaredFrame: 6779, atFrame: 6803 }]);
});

test('57-A silent reactions within one composition follow separate words even without a new cut', () => {
  const clip = { fps: 24, shots: [{ id: '22', startFrame: 5000, endFrame: 5100, words: [
    { char: '低', t: 5007 / 24 }, { char: '下', t: 5008 / 24 }, { char: '想', t: 5092 / 24 },
  ] }] };
  const scene = { parts: [
    { id: '21', startFrame: 4900, frames: 100, originals: [['pair']] },
    { id: '22', startFrame: 5000, frames: 100, originals: [['pair']] },
  ] };
  const check = (firstFrame: number) => checkActionTiming(clip, [
    { id: '22', token: '低下', charIndex: 1, result: '低头', firstFrame, basis: '看左侧的脸' },
    { id: '22', token: '想', result: '张口', firstFrame: 5092, basis: '看右侧的脸' },
  ], scene);
  assert.equal(check(5008).heldCuts[0].firstChangeFrame, null);
  assert.equal(check(5008).timingMatched, true);
  for (const report of [check(5008), check(5092)]) {
    assert.ok(report.frames.some(f => f.frame === 5050 && f.purpose.includes('「低头」与「张口」之间')));
  }
  assert.deepEqual(check(5092).checks.map(c => c.deltaFrames), [84, 0]);
});
