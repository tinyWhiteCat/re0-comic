import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { PNG } from 'pngjs';
import { extractReviewFrames, frameAtTime } from './extract-review-frames.js';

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

test('CLI extracts ordered frames, combines uses, and verifies presentation PTS in a variable-rate clip', async context => {
  const { directory, video, requests, output } = await fixture(context);
  await writeFile(requests, JSON.stringify({ frames: [
    { frame: 13, purpose: '主体' },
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

test('time cues use the displayed VFR frame from the first PTS and merge adjacent uses', async context => {
  const { video, requests, output } = await fixture(context);
  await writeFile(requests, JSON.stringify({ frames: [
    { timeMs: 0, purpose: '开场' },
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
