import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { PNG } from 'pngjs';
import { checkConstantRate, extractReviewFrames, frameAtTime, screenCadence, verifyReviewFrames } from './extract-review-frames.js';
import { locateFeedback } from './locate-feedback.js';

const exec = promisify(execFile);
const cli = fileURLToPath(new URL('./extract-review-frames.ts', import.meta.url));

async function fixture(context: TestContext) {
  const directory = await mkdtemp(path.join(tmpdir(), 're0-extract-review-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const video = path.join(directory, '带空格的 成片.mp4');
  await exec('ffmpeg', [
    '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=duration=1:size=160x90:rate=24',
    '-vf', "select='lt(n,12)+not(mod(n,2))',setpts=PTS+300/TB", '-fps_mode', 'passthrough',
    '-c:v', 'libx264', '-bf', '2', '-threads', '2', '-pix_fmt', 'yuv420p', video,
  ]);
  return { directory, video, requests: path.join(directory, '帧请求.json'), output: path.join(directory, '复验') };
}

test('constant-rate feedback checks decode order and display cadence separately at seams', () => {
  const expected = { fps: 24, totalFrames: 4 };
  const packets = [-2, -1, 0, 1].map(dts => ({ dts }));
  checkConstantRate(expected, packets, [0, 42, 83, 125], [1n, 1000n]);
  assert.throws(() => checkConstantRate(expected, packets, [5, 6, 8, 9], [1n, 24n]), /PTS/);
  assert.throws(() => checkConstantRate(expected, [...packets.slice(0, 3), { dts: 0 }], [0, 1, 2, 3], [1n, 24n]), /DTS/);
});

test('matching length does not admit a different file or a variable-rate edit as the feedback version', async context => {
  const { video, requests, output } = await fixture(context);
  const extract = async (expectedVideo: object) => {
    await writeFile(requests, JSON.stringify({ expectedVideo, frames: [{ frame: 0, purpose: '反馈' }] }));
    return extractReviewFrames(video, requests, output);
  };
  await assert.rejects(extract({ fps: 24, totalFrames: 24 }), /实测 18 帧/);
  await assert.rejects(extract({ fps: 24, totalFrames: 18 }), /PTS/);
  await assert.rejects(extract({ fps: 24, totalFrames: 18, sha256: 'V1' }), /expectedVideo/);
  await exec('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=duration=1:size=160x90:rate=24',
    '-c:v', 'libx264', '-bf', '2', '-threads', '2', video]);
  const expected = { fps: 24, totalFrames: 24, sha256: createHash('sha256').update(await readFile(video)).digest('hex') };
  await assert.rejects(extract({ ...expected, sha256: '0'.repeat(64) }), /成片 SHA-256/);
  const cuts = path.join(path.dirname(requests), 'cuts.json');
  await writeFile(cuts, JSON.stringify({ fps: 24, frames: 24, list: [
    { id: '38', f: 0, end: 6 }, { id: '39a', f: 6, end: 18 }, { id: '39', f: 18, end: 24 },
  ] }));
  await writeFile(requests, JSON.stringify(await locateFeedback(cuts, 'V2', ['0:00.5'], 24, expected.sha256)));
  const result = await extractReviewFrames(video, requests, output);
  assert.deepEqual(result.expectedVideo, expected);
  assert.deepEqual(result.frames.map(frame => frame.frame), [5, 6, 12, 17, 18]);
});

test('CLI extracts ordered frames, combines uses, and verifies presentation PTS in a variable-rate clip', async context => {
  const { directory, video, requests, output } = await fixture(context);
  await writeFile(requests, JSON.stringify({ frames: [
    { frame: 13, purpose: '主体', shotId: '01B', source: '既有动作报告' },
    { frame: 0, purpose: '片头' },
    { frame: 13, purpose: '切点复验' },
    { frame: 13, purpose: '主体' },
  ] }));
  const { stdout } = await exec(process.execPath, ['--import', 'tsx', cli, video, requests, output]);
  assert.match(stdout, /提取 2 帧/);
  assert.deepEqual((await readdir(output)).sort(), ['decoder.log', 'frame-000000.png', 'frame-000013.png', 'manifest.json']);
  const report = JSON.parse(await readFile(path.join(output, 'manifest.json'), 'utf8'));
  assert.equal(report.source.frameCount, 18);
  assert.equal(report.decoder.passes, 1);
  assert.equal(report.decoder.verifiedFrameCount, 3); // Includes the last frame.
  assert.deepEqual(report.frames.map((sample: { frame: number; purposes: string[] }) => [sample.frame, sample.purposes]), [
    [0, ['片头']], [13, ['主体', '切点复验']],
  ]);
  const [numerator, denominator] = report.source.timeBase.split('/').map(Number);
  assert.equal(report.frames[0].pts * numerator / denominator, 300);
  assert.equal(report.frames[1].pts * numerator / denominator, 300 + 14 / 24);
  const actual = await readFile(path.join(output, 'frame-000013.png'));
  assert.equal(createHash('sha256').update(actual).digest('hex'), report.frames[1].sha256);
  const reference = path.join(directory, 'reference.png');
  await exec('ffmpeg', [
    '-v', 'error', '-i', video, '-vf', 'select=eq(n\\,13)',
    '-frames:v', '1', '-threads', '2', reference,
  ]);
  const expectedPixels = PNG.sync.read(await readFile(reference));
  assert.deepEqual(PNG.sync.read(actual).data, expectedPixels.data);
});

test('verify checks full frames and crops without the source, including same-size overwrites', async context => {
  const { video, requests, output } = await fixture(context);
  await writeFile(requests, JSON.stringify({ frames: [{
    startFrame: 1, endFrame: 2, purpose: '拼图', crop: { width: 8, height: 8, points: [[1, 0, 0]] },
  }] }));
  const { frames: [frame] } = await extractReviewFrames(video, requests, output);
  await rm(video);
  await rm(requests);
  const verify = () => exec(process.execPath, ['--import', 'tsx', cli, '--verify', output]);
  assert.match((await verify()).stdout, /1 张全图和 1 张局部图/);
  const full = path.join(output, frame.file), crop = path.join(output, frame.crops![0].file);
  const original = await readFile(full);
  await writeFile(full, PNG.sync.write(new PNG({ width: 160, height: 90 })));
  await assert.rejects(verify(), { code: 1, stderr: /frame-000001\.png.*SHA-256/ });
  await writeFile(full, original);
  await writeFile(crop, original);
  await assert.rejects(verifyReviewFrames(output), /crop-1\/frame-000001\.png.*SHA-256/);
  await rm(crop);
  await assert.rejects(verifyReviewFrames(output), /ENOENT.*frame-000001\.png/);
});

test('verify rejects paths outside the output and symlinks even when the bytes match', async context => {
  const directory = await mkdtemp(path.join(tmpdir(), 're0-review-paths-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const output = path.join(directory, 'frames'), file = 'frame-000012.png';
  const full = path.join(output, file), manifest = path.join(output, 'manifest.json');
  const sha256 = createHash('sha256').update('image').digest('hex');
  const save = (frame: object) => writeFile(manifest, JSON.stringify({ frames: [frame] }));
  await mkdir(output);
  await writeFile(path.join(directory, file), 'image');
  await save({ frame: 12, file: '../' + file, sha256 });
  await assert.rejects(verifyReviewFrames(output), /file/);
  await save({ frame: 12, file, sha256 });
  await symlink(path.join(directory, file), full);
  await assert.rejects(verifyReviewFrames(output), /普通文件/);
  await rm(full);
  await writeFile(full, 'image');
  await save({ frame: 12, file, sha256, crops: [{ file: 'crop-1/' + file, sha256 }] });
  await symlink(directory, path.join(output, 'crop-1'), 'dir');
  await assert.rejects(verifyReviewFrames(output), /局部图路径/);
  await rename(manifest, path.join(directory, 'outside.json'));
  await symlink(path.join(directory, 'outside.json'), manifest);
  await assert.rejects(verifyReviewFrames(output), /manifest.json.*普通文件/);
});

test('time cues use the displayed VFR frame from the first PTS and merge adjacent uses', async context => {
  const { video, requests, output } = await fixture(context);
  await writeFile(requests, JSON.stringify({ frames: [
    { timeMs: 0, purpose: '开场', shotId: '00' },
    { frame: 12, purpose: '主体' },
    { timeMs: 500, purpose: '起跳' },
    { timeMs: 583, purpose: '落地' }, // Frame 13 starts at 583⅓ ms.
    { timeMs: 583, purpose: '落地' },
    { timeMs: 950, purpose: '片尾' },
  ] }));
  const { frames } = await extractReviewFrames(video, requests, output);
  assert.deepEqual(frames.map(({ frame, purposes }) => [frame, purposes]), [
    [0, ['开场（0 ms，当帧）']], [1, ['开场（0 ms，后一帧）']],
    [11, ['起跳（500 ms，前一帧）', '落地（583 ms，前一帧）']],
    [12, ['主体', '起跳（500 ms，当帧）', '落地（583 ms，当帧）']],
    [13, ['起跳（500 ms，后一帧）', '落地（583 ms，后一帧）']],
    [16, ['片尾（950 ms，前一帧）']], [17, ['片尾（950 ms，当帧）']],
  ]);
});

test('the last frame ends exclusively, with no assumed duration when missing', () => {
  const at = (ms: number, duration?: number) => frameAtTime(ms, [-2, -1, 0], [1n, 4n], duration);
  assert.equal(at(500), 2);
  assert.throws(() => at(501), /越界/);
  assert.equal(at(749, 1), 2);
  assert.throws(() => at(750, 1), /越界/);
});

test('continuous ranges fill gaps once and keep independent moving and fixed crops at native resolution', async context => {
  const { video, requests, output } = await fixture(context);
  const moving = { width: 13, height: 11, points: [[10, 0, 10], [12, 7, 2], [15, 10, 5]] };
  await writeFile(requests, JSON.stringify({ frames: [
    { startFrame: 10, endFrame: 16, purpose: '侧脸', crop: moving },
    { frame: 13, purpose: '触地' },
    { startFrame: 12, endFrame: 14, purpose: '双脚', crop: { width: 16, height: 8, points: [[12, 144, 82]] } },
    { startFrame: 15, endFrame: 18, purpose: '站稳' },
    { timeMs: 500, purpose: '触地附近' }, // 11, 12, 13, including an existing point.
  ] }));
  const { frames, ranges, decoder } = await extractReviewFrames(video, requests, output);
  assert.equal(decoder.passes, 1);
  assert.deepEqual(ranges?.map(r => r.pointSamples), [3, 2, 0]);
  assert.ok(ranges?.every(r => !('delta' in r)));
  assert.deepEqual(frames.map(f => f.frame), [10, 11, 12, 13, 14, 15, 16, 17]);
  assert.deepEqual(frames[3].purposes, ['触地', '触地附近（500 ms，后一帧）', '侧脸', '双脚']);
  assert.deepEqual(frames.flatMap(f => f.crops?.map(c => [f.frame, c.x, c.y]) ?? []), [
    [10, 0, 10], [11, 4, 6], [12, 7, 2], [12, 144, 82], [13, 8, 3], [13, 144, 82], [14, 9, 4], [15, 10, 5],
  ]);
  for (const f of frames) {
    const source = PNG.sync.read(await readFile(path.join(output, f.file)));
    for (const c of f.crops ?? []) {
      const bytes = await readFile(path.join(output, c.file));
      assert.equal(createHash('sha256').update(bytes).digest('hex'), c.sha256);
      const image = PNG.sync.read(bytes);
      assert.deepEqual([image.width, image.height], [c.width, c.height]);
      for (let row = 0; row < c.height; row++) {
        const start = ((c.y + row) * source.width + c.x) * 4;
        assert.deepEqual(image.data.subarray(row * c.width * 4, (row + 1) * c.width * 4),
          source.data.subarray(start, start + c.width * 4));
      }
    }
  }
});

test('resting poses keep their own crops and share full frames without stretching the action range', async context => {
  const { video, requests, output } = await fixture(context);
  const poses = { before: [1, 0, 0], after: [17, 144, 82] };
  const fixed = { width: 16, height: 8, points: [[9, 60, 42]], context: poses, deltaThreshold: 15 };
  await writeFile(requests, JSON.stringify({ frames: [
    { startFrame: 9, endFrame: 12, purpose: '袖口', crop: fixed },
    { frame: 1, purpose: '举手前的站姿' },
    { startFrame: 11, endFrame: 13, purpose: '手腕', crop: {
      width: 8, height: 8, points: [[11, 55, 10], [12, 67, 15]],
      context: { before: [9, 42, 10], after: [17, 81, 20] },
    } },
  ] }));
  const { frames, ranges, decoder } = await extractReviewFrames(video, requests, output);
  assert.equal(decoder.passes, 1);
  assert.deepEqual(frames.map(f => f.frame), [1, 9, 10, 11, 12, 17]);
  assert.deepEqual(frames[0].purposes, ['举手前的站姿', '袖口（动作前）']);
  assert.deepEqual(frames.at(-1)!.purposes, ['袖口（动作后）', '手腕（动作后）']);
  assert.deepEqual(ranges?.[0].context, poses);
  assert.deepEqual(ranges?.map(r => r.pointSamples), [0, 0]);
  assert.deepEqual(ranges?.[0].delta?.pairs.map(p => [p.fromFrame, p.toFrame]), [[9, 10], [10, 11]]);
  assert.deepEqual(frames.flatMap(f => f.crops?.map(c => [f.frame, c.x, c.y]) ?? []), [
    [1, 0, 0], [9, 60, 42], [9, 42, 10], [10, 60, 42], [11, 60, 42],
    [11, 55, 10], [12, 67, 15], [17, 144, 82], [17, 81, 20],
  ]);
  for (const crop of frames.at(-1)!.crops!) {
    const bytes = await readFile(path.join(output, crop.file));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), crop.sha256);
  }
});

test('fixed crop deltas count RGB changes once per pixel and retain the first peak of each range', async context => {
  const dir = await mkdtemp(path.join(tmpdir(), 're0-review-delta-'));
  context.after(() => rm(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'delta.mkv'), requests = path.join(dir, 'frames.json'), output = path.join(dir, 'review');
  // The first pixel changes by exactly 20 in red, then 21 in blue. The next
  // changes all three channels together. The third changes only its alpha.
  const raw = Buffer.alloc(5 * 8 * 4 * 4);
  for (let i = 0; i < 5; i++) {
    const on = i === 2 || i === 3, v = on ? 255 : 0;
    raw.set([i ? 20 : 0, 0, on ? 21 : 0, 255, v, v, v, 255, 0, 0, 0, i * 50], i * 8 * 4 * 4);
  }
  await writeFile(path.join(dir, 'frames.rgba'), raw);
  await exec('ffmpeg', [
    '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '8x4', '-r', '24', '-i', path.join(dir, 'frames.rgba'),
    '-c:v', 'ffv1', '-pix_fmt', 'bgra', '-threads', '1', video,
  ]);
  const range = (startFrame: number, endFrame: number, x: number, width: number, deltaThreshold: number) => ({
    startFrame, endFrame, purpose: '补景', crop: { width, height: 1, points: [[startFrame, x, 0]], deltaThreshold },
  });
  await writeFile(requests, JSON.stringify({ frames: [
    range(0, 5, 0, 3, 20), range(1, 5, 1, 1, 254), range(0, 2, 0, 1, 0), range(2, 5, 2, 1, 0),
  ] }));
  const { stdout } = await exec(process.execPath, ['--import', 'tsx', cli, video, requests, output]);
  assert.match(stdout, /crop-1 变化像素峰值在第 1 至 2 帧，2 个像素超过阈值 20。仅供定位/);
  const result = JSON.parse(await readFile(path.join(output, 'manifest.json'), 'utf8'));
  const expected = (threshold: number, start: number, counts: number[], peak: number) => {
    const pairs = counts.map((changedPixels, i) => ({ fromFrame: start + i, toFrame: start + i + 1, changedPixels }));
    return { threshold, pairs, peak: pairs[peak] };
  };
  assert.equal(result.decoder.passes, 1);
  assert.deepEqual(result.ranges.map((r: { delta: unknown }) => r.delta), [
    expected(20, 0, [0, 2, 0, 2], 1), expected(254, 1, [1, 0, 1], 0),
    expected(0, 0, [1], 0), expected(0, 2, [0, 0], 0),
  ]);
});

test('fixed landmarks separate half-rate movement from full-rate motion, static areas and a single cut', async context => {
  const dir = await mkdtemp(path.join(tmpdir(), 're0-cadence-'));
  context.after(() => rm(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'pan.mkv'), request = path.join(dir, 'request.json');
  // Four adjacent crops of the same ramp. A moving object outside a crop
  // must not mask the repeated background in it.
  const raw = Buffer.alloc(18 * 32 * 8 * 4);
  for (let frame = 0; frame < 18; frame++) {
    for (let pixel = 0; pixel < 32 * 8; pixel++) {
      const x = pixel % 32;
      const dx = [frame - frame % 2, frame, 0, frame < 9 ? 0 : 10][Math.floor(x / 8)];
      const value = (dx + x % 8) * 5;
      raw.set([value, value, value, 255], (frame * 32 * 8 + pixel) * 4);
    }
  }
  await writeFile(path.join(dir, 'pan.rgba'), raw);
  await exec('ffmpeg', [
    '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '32x8', '-r', '24', '-i', path.join(dir, 'pan.rgba'),
    '-c:v', 'ffv1', '-pix_fmt', 'bgra', '-threads', '1', video,
  ]);
  const range = (x: number, startFrame = 1) => ({
    startFrame, endFrame: 18, purpose: '地标', crop: { width: 8, height: 8, points: [[startFrame, x, 0]], cadence: true },
  });
  const combined = range(0, 0);
  await writeFile(request, JSON.stringify({ frames: [
    range(0), range(8), range(16), range(24), { ...combined, crop: { ...combined.crop, deltaThreshold: 4 } },
  ] }));
  const result = await extractReviewFrames(video, request, path.join(dir, 'report'));
  const ranges = result.ranges!;
  assert.equal(result.decoder.passes, 1);
  assert.deepEqual(ranges.map(r => r.cadence?.status),
    ['alternating', 'no-pattern', 'low-change', 'low-change', 'alternating']);
  const first = ranges[0].cadence!;
  assert.equal(first.evenMedianMae, 0);
  assert.equal(first.oddMedianMae, 10);
  assert.equal(first.alternatingGroups, 8);
  assert.equal(first.groups, 8);
  assert.deepEqual(first.pairs[0], { fromFrame: 1, toFrame: 2, mae: 10 });
  assert.equal(ranges[0].delta, undefined);
  assert.equal(ranges[1].cadence!.evenMedianMae, 5);
  assert.equal(ranges[4].cadence!.pairs.length, 17);
  assert.equal(ranges[4].cadence!.groups, 8);
  assert.equal(ranges[4].delta!.peak.changedPixels, 64);
});

test('cadence tolerates small residual changes and distinguishes recurring alternation from isolated spikes', () => {
  const pts = Array.from({ length: 9 }, (_, frame) => Math.round(1000 * frame / 24));
  const pairs = (values: number[]) => values.map((mae, fromFrame) => ({ fromFrame, toFrame: fromFrame + 1, mae }));
  const trace = pairs([1.4, 0.6, 1.3, 0.52, 1.28, 0.32, 1.1, 0.82]);
  const result = screenCadence(trace, pts);
  assert.equal(result.status, 'alternating');
  assert.equal(result.alternatingGroups, 3);
  assert.equal(screenCadence(pairs([1, 1, 8, 0, 0.8, 0.9, 1, 1]), pts).status, 'no-pattern');
  assert.equal(screenCadence(pairs([0, 0.1, 0, 0.2, 0, 0.1, 0, 0.2]), pts).status, 'low-change');
  assert.throws(() => screenCadence(trace.slice(1), pts), /八对/);
  assert.throws(() => screenCadence(trace, pts.slice(1)), /PTS/);
  assert.throws(() => screenCadence([...trace.slice(0, 7), trace[0]], pts), /连续帧对/);
});

test('cadence warns about irregular presentation intervals instead of classifying motion', async context => {
  const { video, requests, output } = await fixture(context);
  await writeFile(requests, JSON.stringify({ frames: [{
    startFrame: 9, endFrame: 18, purpose: '帧间隔', crop: { width: 40, height: 20, points: [[9, 0, 0]], cadence: true },
  }] }));
  const result = await extractReviewFrames(video, requests, output);
  assert.equal(result.ranges![0].cadence!.status, 'irregular-pts');
});

test('bad intervals and incomplete, ambiguous or out-of-bounds crop tracks cannot publish partial output', async context => {
  const { directory, video, requests, output } = await fixture(context);
  const before = await readdir(directory);
  const range = { startFrame: 3, endFrame: 7, purpose: '举手' };
  const crop = { width: 8, height: 8, points: [[3, 0, 0]] };
  for (const item of [
    { endFrame: 3 }, { endFrame: 1 }, { endFrame: 19 }, { endFrame: Number.MAX_SAFE_INTEGER },
    { startFrame: -1 }, { endFrame: 4.1 }, { frame: 4 }, { timeMs: 5 }, { crop: { ...crop, width: 0 } },
    { endFrame: 4, crop: { ...crop, deltaThreshold: 0 } },
    { crop: { ...crop, points: [[3, 0, 0], [6, 2, 1]], deltaThreshold: 20 } },
    ...[
      { before: [1, 0, 0] }, { after: [8, 0, 0] },
      { before: [3, 0, 0], after: [7, 0, 0] }, { before: [1, 0, 0], after: [6, 0, 0] },
      { before: [1, 0, 0], after: [8, 153, 0] }, { before: [-1, 0, 0], after: [8, 0, 0] },
    ].map(context => ({ crop: { ...crop, context } })),
    { crop: { ...crop, cadence: true } }, { crop: { ...crop, cadence: 'true' } },
    { endFrame: 12, crop: { ...crop, points: [[3, 0, 0], [11, 2, 1]], cadence: true } },
    ...[-1, 0.5, 255, '8', null].map(deltaThreshold => ({ crop: { ...crop, deltaThreshold } })),
    ...[[], [[4, 0, 0]], [[3, 1, 1], [5, 4, 4]], [[3, 0, 0], [3, 1, 1], [6, 2, 2]],
      [[3, 1, 1], [6, 153, 0]]].map(points => ({ crop: { ...crop, points } })),
  ]) {
    await writeFile(requests, JSON.stringify({ frames: [{ ...range, ...item }] }));
    await assert.rejects(extractReviewFrames(video, requests, output), /帧请求|区间|裁框/);
  }
  await writeFile(requests, JSON.stringify({ frames: [
    { ...range, crop: { ...crop, context: { before: [2, 0, 0], after: [18, 0, 0] } } },
  ] }));
  await assert.rejects(extractReviewFrames(video, requests, output), /请求帧 18 越界/);
  assert.deepEqual((await readdir(directory)).sort(), [...before, path.basename(requests)].sort());
});

test('rejects invalid or out-of-range frame requests without creating official output', async context => {
  const { video, requests, output } = await fixture(context);
  for (const item of [{ frame: 0, timeMs: 0 }, { timeMs: -1 }, { timeMs: 1.5 }, { timeMs: 2 ** 53 }, { timeMs: 0, purpose: ' ' }]) {
    await writeFile(requests, JSON.stringify({ frames: [{ purpose: '切点', ...item }] }));
    await assert.rejects(extractReviewFrames(video, requests, output), /timeMs/);
  }
  await writeFile(requests, JSON.stringify({ frames: [{ timeMs: 1001, purpose: '超时' }] }));
  await assert.rejects(extractReviewFrames(video, requests, output), /请求时刻 1001 ms 越界/);
  await writeFile(requests, JSON.stringify({ frames: [{ frame: 1.5, purpose: '舍入会取错帧' }] }));
  await assert.rejects(extractReviewFrames(video, requests, output), /零起整数/);
  await writeFile(requests, JSON.stringify({ frames: [{ frame: 18, purpose: '超出末帧' }] }));
  await assert.rejects(extractReviewFrames(video, requests, output), /请求帧 18 越界.*0 至 17/);
  await assert.rejects(readdir(output), { code: 'ENOENT' });
});

test('preserves an existing output directory', async context => {
  const { video, requests, output } = await fixture(context);
  await writeFile(requests, JSON.stringify({ frames: [{ frame: 0, purpose: '片头' }] }));
  await mkdir(output);
  const other = path.join(output, '已交付.png');
  await writeFile(other, 'existing');
  await assert.rejects(extractReviewFrames(video, requests, output), /输出路径已存在/);
  assert.equal(await readFile(other, 'utf8'), 'existing');
  assert.deepEqual(await readdir(output), ['已交付.png']);
});
