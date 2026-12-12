import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { promisify } from 'node:util';
import { screenLongShots } from './screen-long-shots.js';

const exec = promisify(execFile);

async function fixture(context: TestContext) {
  const dir = await mkdtemp(path.join(tmpdir(), 're0-long-shots-'));
  context.after(() => rm(dir, { recursive: true, force: true }));
  return { timeline: path.join(dir, '时间线.json'), video: path.join(dir, '有字幕 的成片.mp4') };
}

test('uses the half-open range and strictly more than ten seconds', async context => {
  const { timeline } = await fixture(context);
  await writeFile(timeline, JSON.stringify({ fps: 24, shots: [
    { id: '18', startFrame: 0, endFrame: 240 },
    { id: '18A', startFrame: 240, endFrame: 481 },
  ] }));
  const report = await screenLongShots(timeline);
  assert.deepEqual(report.shots.map(s => s.id), ['18A']);
  assert.equal(report.shots[0].seconds, 241 / 24);
  assert.equal('frames' in report, false);
});

test('a visual hold spans two shorter voice segments and uses the visual boundaries', async context => {
  const { timeline } = await fixture(context);
  const shots = [{ id: '15B', startFrame: 6624, endFrame: 6809 }, { id: '16', startFrame: 6809, endFrame: 7004 }];
  const visualShots = [{ id: '15B', startFrame: 6624, endFrame: 7008 }];
  await writeFile(timeline, JSON.stringify({ fps: 24, shots, visualShots }));
  assert.deepEqual((await screenLongShots(timeline)).shots, [{ ...visualShots[0], seconds: 16 }]);
  await writeFile(timeline, JSON.stringify({ fps: 24, shots, visualShots: [] }));
  await assert.rejects(screenLongShots(timeline), /visualShots/);
});

test('rejects overlapping, empty, duplicate or out-of-range shots', async context => {
  const { timeline } = await fixture(context);
  for (const [id, startFrame, endFrame] of [['02', 10, 40], ['02', 20, 20], ['01', 20, 40], ['02', 20, 41]]) {
    await writeFile(timeline, JSON.stringify({ fps: 24, frames: 40, shots: [
      { id: '01', startFrame: 0, endFrame: 20 }, { id, startFrame, endFrame },
    ] }));
    await assert.rejects(screenLongShots(timeline), /帧范围|镜号/);
  }
});

test('ranks by the quietest window, skipping subtitles and changes across the cut', async context => {
  const { timeline, video } = await fixture(context);
  // The entire upper image flashes for 12 s. Only the bottom strip flashes after the cut.
  await exec('ffmpeg', [
    '-v', 'error', '-f', 'lavfi', '-i', 'color=black:size=160x96:rate=12:duration=24',
    '-vf', "drawbox=c=white:t=fill:enable='lt(n,144)*lt(mod(n,12),6)',drawbox=y=76:c=white:t=fill:enable='lt(mod(n,12),6)'",
    '-c:v', 'libx264', '-crf', '0', '-threads', '2', video,
  ]);
  const shots = [{ id: '18', startFrame: 0, endFrame: 143 }, { id: '19', startFrame: 143, endFrame: 288 }];
  await writeFile(timeline, JSON.stringify({ fps: 12, frames: 288, shots }));
  const report = await screenLongShots(timeline, video);
  assert.ok(report.frames);
  assert.deepEqual(report.shots.map(s => s.id), ['19', '18']);
  assert.deepEqual(report.frames.slice(0, 3).map(f => f.frame), [144, 162, 180]);
  assert.equal(report.shots[0].meanChange, 0);
  assert.ok(report.shots[1].quietestChange > 200);
  await writeFile(timeline, JSON.stringify({ fps: 12, frames: 289, shots }));
  await assert.rejects(screenLongShots(timeline, video), /帧数/);
  await writeFile(timeline, JSON.stringify({ fps: 10, shots }));
  await assert.rejects(screenLongShots(timeline, video), /帧率/);
});
