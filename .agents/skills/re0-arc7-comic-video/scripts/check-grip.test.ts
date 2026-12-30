import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkGrip } from './check-grip.js';

function sample(frame: number, x: number, state?: string) {
  return { frame, palm: [x, 0], axisDeg: 360,
    weapon: state ? { grip: [x, 0], tip: [x + (state === 'whole' ? 100 : 20), 0], guardPx: 10, state } : undefined };
}
function fixture() {
  const samples = [sample(101, 1, 'forming'), sample(102, 2, 'whole'), sample(103, 3, 'whole'),
    sample(104, 4, 'broken'), sample(105, 5), sample(106, 6, 'whole')];
  const right = { hand: '右', maxStepPx: 2, minBladePx: 80, samples, hits: [{ frame: 103, point: [103, 0], breaks: true }] };
  return { startFrame: 101, frameCount: 6, maxGapPx: 0.5, maxAngleDeg: 3,
    tracks: [right, { ...structuredClone(right), hand: '左' }] };
}

test('握剑逐手计数，跨过整圈的角度等价，空手、凝刃和断刃不受全长限制', () => {
  const report = checkGrip(fixture());
  assert.equal(report.passed, true);
  assert.deepEqual(report.results.map(r => [r.whole, r.shortestBladePx, r.hits]), [[3, 90, 1], [3, 90, 1]]);
});

test('同一次返修同时查握点脱手、转角、露刃和再起手的跳位', () => {
  const p = fixture(), left = p.tracks[1].samples;
  left[0].palm = [0, 0];
  left[1].axisDeg = 66;
  left[2].weapon!.guardPx = 40;
  left[4].palm = [20, 0];
  const report = checkGrip(p);
  assert.equal(report.passed, false);
  assert.deepEqual(report.issues.map(r => [r.hand, r.frame, r.reason]), [
    ['左', 101, '握点脱手'], ['左', 102, '刃向偏离手中握轴'], ['左', 103, '护手外剑身过短'],
    ['左', 105, '掌心跳位'], ['左', 106, '掌心跳位'],
  ]);
});

test('逐次核对接触点和碎裂先后，接触不碎可单独声明', () => {
  const p = fixture(), right = p.tracks[0];
  right.hits[0].point = [104, 1];
  right.samples[1] = sample(102, 2, 'broken');
  right.samples[3] = sample(104, 4);
  assert.deepEqual(checkGrip(p).issues.map(r => r.reason), ['剑尖未到接触点', '接触前剑刃不完整', '接触后一帧未见断刃']);
  right.hits[0].breaks = false;
  right.samples[2] = sample(103, 3, 'broken');
  assert.deepEqual(checkGrip(p).issues.map(r => r.reason), ['接触时剑刃不完整']);
  right.samples[5] = sample(106, 6);
  assert.equal(checkGrip(p).results[0].shortestBladePx, null);
  assert.match(checkGrip(p).issues[0].reason, /整段/);
});

test('拒绝删帧、重复手、缺少碎裂前后帧、无效方向和错序接触', () => {
  const p = fixture();
  assert.throws(() => checkGrip({ ...p, frameCount: 5 }), /连续/);
  assert.throws(() => checkGrip({ ...p, tracks: [p.tracks[0], p.tracks[0]] }), /同一只手/);
  const right = p.tracks[0];
  right.hits[0].frame = 106;
  assert.throws(() => checkGrip(p), /前后/);
  right.hits[0].frame = 103;
  right.hits.push(right.hits[0]);
  assert.throws(() => checkGrip(p), /递增/);
  right.samples[0].weapon!.tip = [1, 0];
  assert.throws(() => checkGrip(p), /柄尖重合/);
});
