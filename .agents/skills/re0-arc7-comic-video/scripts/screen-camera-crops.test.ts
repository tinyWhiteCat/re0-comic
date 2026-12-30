import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { screenCameraCrops, screenCutCrops, screenSampleCrop, screenStoryboardCrops } from './screen-camera-crops.js';

async function fixture(context: TestContext) {
  const dir = await mkdtemp(path.join(tmpdir(), 'camera-crops-'));
  context.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, 'visual'));
  const save = async (name: string, data: Buffer | object) => {
    const bytes = Buffer.isBuffer(data) ? data : Buffer.from(JSON.stringify(data));
    await writeFile(path.join(dir, name), bytes);
    return createHash('sha256').update(bytes).digest('hex');
  };
  const sha256 = await save('source.png', PNG.sync.write(new PNG({ width: 160, height: 90 })));
  const enhanced = await save('enhanced.png', PNG.sync.write(new PNG({ width: 480, height: 270 })));
  const keys = [[0, 1, 0.5, 0.5], [0.5, 4, 0.5, 0.5], [1, 1, 0.5, 0.5]];
  const scene = { id: '01', at: 0, n: 5, source: 'source.png', sha256, keys };
  const timing = { fps: 24, frames: 5, shots: [{ id: '01', frame: 0, frames: 5 }] };
  const timeline = await save('timeline.json', timing);
  const plan = (data: object) => save('visual/manifest.json', { timeline, scenes: [scene], ...data });
  return { dir, scene, timing, enhanced, plan, save };
}

function cropCli(mode: '--sample' | '--storyboard', file: string, ...args: string[]) {
  const cli = fileURLToPath(new URL('./screen-camera-crops.ts', import.meta.url));
  return spawnSync(process.execPath, ['--import', 'tsx', cli, mode, file, '1920x1080', ...args], { encoding: 'utf8' });
}
const storyboardCli = cropCli.bind(null, '--storyboard');

test('a single trial panel uses the submission threshold before a storyboard exists', async context => {
  const { dir, save } = await fixture(context);
  const file = path.join(dir, 'panel.png');
  const png = (width: number, height: number) => PNG.sync.write(new PNG({ width, height }));
  const hash = await save('panel.png', png(1168, 657));
  const cli = cropCli.bind(null, '--sample', file);
  const trial = cli('--zoom', '1.08');
  assert.equal(trial.status, 2, trial.stderr);
  const report = JSON.parse(trial.stdout);
  assert.equal(report.sourceSHA256, hash);
  assert.equal(report.storyboardSHA256, undefined);
  assert.deepEqual(report.nativeCrop, [1081, 608]);
  assert.deepEqual(report.risks, ['below720']);
  assert.deepEqual(report.required, [1672, 941]);
  assert.deepEqual(report.target, [2074, 1167]);
  assert.equal(report.resolution.passed, false);
  const missingZoom = cli();
  assert.equal(missingZoom.status, 1);
  assert.match(missingZoom.stderr, /--zoom/);
  assert.equal(cli('--zoom', '1', '--storyboard').status, 1);
  assert.equal(cli('--zoom', '1', '--preflight').status, 1);
  await save('panel.png', png(1672, 941));
  assert.equal(cli('--zoom', '1.08').status, 0);
  assert.equal((await screenSampleCrop(file, '1280x720', 1.08)).resolution.passed, true);
  assert.equal((await screenSampleCrop(file, '3840x2160', 1)).resolution.passed, true);
  await save('panel.png', png(1672, 940));
  assert.equal((await screenSampleCrop(file, '1280x720', 1.08)).resolution.passed, false);
});

test('a native ImageGen panel passes at 1080p with zoom, but undersized crops and upscaled inserts fail', async context => {
  const { dir, save } = await fixture(context);
  const art = 'panel.png';
  const artSha256 = await save(art, PNG.sync.write(new PNG({ width: 1672, height: 941 })));
  const main = { id: '01', art, artSha256, maxZoom: 1.25 };
  const file = path.join(dir, 'board.json');
  await save('board.json', { shots: [main] });
  const ok = storyboardCli(file);
  assert.equal(ok.status, 0, ok.stderr);
  const report = JSON.parse(ok.stdout);
  assert.deepEqual(report.resolution, { minimumNative: [1672, 941], passed: true, failures: [] });
  assert.deepEqual(report.needsUpscale, ['01']);
  assert.deepEqual(report.scenes[0].target, [2400, 1350]);
  assert.equal(report.visualReview, 'required');
  const insert = { ...main, id: '01B', sourceCrop: [1, 0, 1671, 941] };
  const landing = { ...main, id: '01L', nativeSize: [1672, 940] };
  await save('board.json', { shots: [{ ...main, additionalFrames: [insert], landing }] });
  const rejected = storyboardCli(file);
  assert.equal(rejected.status, 2);
  assert.match(rejected.stderr, /按默认规格.*不能送审/);
  assert.deepEqual(JSON.parse(rejected.stdout).resolution, { minimumNative: [1672, 941], passed: false, failures: [
    { id: '01B', source: [1671, 941], required: [1672, 941], missingZoom: false },
    { id: '01L', source: [1672, 940], required: [1672, 941], missingZoom: false },
  ] });
  const preflight = storyboardCli(file, '--preflight');
  assert.equal(preflight.status, 2);
  assert.equal(preflight.stderr, rejected.stderr);
  assert.equal(preflight.stdout, rejected.stdout);
});

test('output size and zoom affect the crop estimate only, and zoom still must be known', async context => {
  const { dir, save } = await fixture(context);
  const art = 'original.png';
  const artSha256 = await save(art, PNG.sync.write(new PNG({ width: 1920, height: 1080 })));
  const file = path.join(dir, 'board.json');
  const shot = { id: '01', art, artSha256 };
  await save('board.json', { shots: [shot] });
  const missing = await screenStoryboardCrops(file, '1920x1080');
  assert.equal(missing.resolution.failures[0].missingZoom, true);
  assert.equal((await screenStoryboardCrops(file, '1920x1080', 1)).resolution.passed, true);
  const bigger = await screenStoryboardCrops(file, '3840x2160', 1);
  assert.equal(bigger.resolution.passed, true);
  assert.deepEqual(bigger.scenes[0].target, [3840, 2160]);
  await save('board.json', { shots: [{ ...shot, maxZoom: 1.08 }] });
  const preview = await screenStoryboardCrops(file, '1280x720', 1);
  assert.deepEqual(preview.needsUpscale, []);
  assert.equal(preview.resolution.passed, true);
  assert.deepEqual(preview.scenes[0].target, [1383, 778]);
  await save('board.json', { shots: [{ ...shot, sourceCrop: [0, 0, 820, 461], maxZoom: 1 }] });
  const cropped = await screenStoryboardCrops(file, '1280x720');
  assert.deepEqual(cropped.resolution.failures[0].required, [1672, 941]);
  assert.deepEqual(cropped.priorityReview, ['01']);
  assert.deepEqual(cropped.scenes[0].risks, ['below720']);
});

test('cut and camera reports keep the same native floor while measuring tight crops', async context => {
  const { dir, save, scene, plan } = await fixture(context);
  const sha256 = await save('original.png', PNG.sync.write(new PNG({ width: 1672, height: 941 })));
  await plan({ scenes: [{ ...scene, source: 'original.png', sha256 }] });
  await save('cuts.json', { fps: 24, frames: 5, scenes: [
    { id: '01', visualId: '01-0', art: 'original.png', sha256, frame: 0, endFrame: 5, maxZoom: 4 },
  ] });
  const cuts = await screenCutCrops(path.join(dir, 'cuts.json'), '1920x1080');
  const camera = await screenCameraCrops(dir, '1920x1080');
  for (const report of [cuts, camera]) {
    assert.deepEqual(report.resolution, { minimumNative: [1672, 941], passed: true, failures: [] });
    assert.equal(report.scenes[0].nativeCrop[0], 418);
    assert.equal(report.visualReview, 'required');
  }
  assert.deepEqual(cuts.scaleAtLeast2x, ['original.png']);
  assert.ok(camera.counts.horizontal2x > 0);
});

test('storyboard screening counts the single panel and distinguishes a planned zoom from an estimate', async context => {
  const { dir, save } = await fixture(context);
  const art = 'panel.png';
  const artSha256 = await save(art, PNG.sync.write(new PNG({ width: 816, height: 459 })));
  const before = { id: '54A', art, artSha256, maxZoom: 4 / 3, position: 'before' };
  const shot = { id: '54', image: art, imageSha256: artSha256, native: [1672, 941], additionalFrames: [before] };
  const file = path.join(dir, 'board.json');
  const digest = await save('board.json', { shots: [shot] });
  const result = await screenStoryboardCrops(file, '1920x1080', 1.25);
  assert.equal(result.storyboardSHA256, digest);
  assert.deepEqual(result.needsUpscale, ['54A', '54']);
  assert.deepEqual(result.scaleAtLeast2x, ['54A', '54']);
  assert.deepEqual(result.fullFrameOnly, []);
  assert.deepEqual(result.priorityReview, ['54A', '54']);
  assert.deepEqual(result.shotCounts, { total: 2, priorityReview: 2, below720: 2, horizontal2x: 2, horizontal3x: 1 });
  assert.equal(result.visualReview, 'required');
  const [first, second] = result.scenes;
  assert.deepEqual(first.source, [816, 459]);
  assert.deepEqual(first.nativeCrop, [612, 344]);
  assert.deepEqual(first.risks, ['below720', 'horizontal2x', 'horizontal3x']);
  assert.deepEqual(first.target, [2560, 1440]);
  assert.equal(first.zoomSource, 'maxZoom');
  assert.equal(second.zoomSource, 'scenario');
  assert.deepEqual(second.risks, ['below720', 'horizontal2x']);
  assert.deepEqual(second.nativeCrop, [653, 367]);
  const full = await screenStoryboardCrops(file, '816x459');
  assert.deepEqual(full.needsUpscale, ['54A']);
  assert.deepEqual(full.scaleAtLeast2x, []);
  assert.deepEqual(full.fullFrameOnly, ['54']);
  assert.equal(full.scenes[1].zoomSource, 'fullFrame');
  assert.deepEqual(full.scenes[1].nativeCrop, [816, 459]);
});

test('checks a landing insert independently of its higher resolution parent', async context => {
  const { dir, scene, save, enhanced } = await fixture(context);
  const landing = { id: '22L', art: scene.source, artSha256: scene.sha256 };
  await save('board.json', { shots: [{ id: '22', art: 'enhanced.png', artSha256: enhanced, landing }] });
  const report = await screenStoryboardCrops(path.join(dir, 'board.json'), '320x180');
  assert.deepEqual(report.scaleAtLeast2x, ['22L']);
  assert.equal(report.scenes.length, 2);
});

test('preflight adds the tightest shot and missing zoom summary without changing the submission rules or JSON', async context => {
  const { dir, save } = await fixture(context);
  const file = path.join(dir, 'board.json');
  const panel = async (id: string, width: number, height: number, maxZoom?: number) => {
    const art = id + '.png';
    const artSha256 = await save(art, PNG.sync.write(new PNG({ width, height })));
    return { id, art, artSha256, maxZoom };
  };
  const small = await panel('45', 592, 333, 1.08);
  const edge = await panel('45B', 960, 540, 1);
  const full = await panel('60', 2074, 1167);
  await save('board.json', { shots: [full, { ...small, additionalFrames: [edge] }] });
  const plain = storyboardCli(file);
  assert.equal(plain.status, 2);
  assert.doesNotMatch(plain.stderr, /scaleAtLeast2x|fullFrameOnly/);
  const warning = storyboardCli(file, '--preflight');
  assert.equal(warning.status, 2);
  assert.equal(warning.stdout, plain.stdout);
  assert.equal(warning.stderr.match(/不能送审/g)?.length, 1);
  assert.match(warning.stderr, /2\/3.*45.*3\.50.*548×308/);
  assert.match(warning.stderr, /1 幅.*fullFrameOnly/);
  const report = JSON.parse(warning.stdout);
  assert.deepEqual(report.scaleAtLeast2x, ['45', '45B']);
  assert.deepEqual(report.fullFrameOnly, ['60']);
  await save('board.json', { shots: [full] });
  assert.equal(storyboardCli(file).status, 2);
  assert.equal(storyboardCli(file, '--preflight').status, 2);
  const ok = storyboardCli(file, '--preflight', '--zoom', '1.08');
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stderr, '');
  assert.equal(JSON.parse(ok.stdout).visualReview, 'required');
  assert.equal(storyboardCli(file, '--preflight', '--zoom', '0').status, 1);
});

test('storyboard review separates small panels from light upscaling using the unrounded crop height', async context => {
  const { dir, save } = await fixture(context);
  const art = 'original.png';
  const artSha256 = await save(art, PNG.sync.write(new PNG({ width: 1728, height: 972 })));
  const panel = { art, artSha256 };
  const file = path.join(dir, 'board.json');
  await save('board.json', { shots: [
    { ...panel, id: '01', maxZoom: 1.35 }, // Exactly 720, despite floating-point noise.
    { ...panel, id: '02', maxZoom: 1.350675 }, // Just under 720 before rounding.
    { ...panel, id: '03', maxZoom: 1.8 }, // Exactly 2x.
  ] });
  const result = await screenStoryboardCrops(file, '1920x1080');
  assert.deepEqual(result.needsUpscale, ['03', '02', '01']);
  assert.deepEqual(result.priorityReview, ['03', '02']);
  assert.deepEqual(result.scaleAtLeast2x, ['03']);
  assert.deepEqual(result.shotCounts, { total: 3, priorityReview: 2, below720: 2, horizontal2x: 1, horizontal3x: 0 });
  assert.deepEqual(result.scenes[1].nativeCrop, [1279, 720]);
  assert.deepEqual(result.scenes[1].risks, ['below720']);
  for (const scene of result.scenes) {
    const trial = await screenSampleCrop(path.join(dir, art), '1920x1080', scene.maxZoom);
    assert.equal(trial.resolution.passed, true);
    assert.deepEqual(trial.risks, scene.risks);
  }
  assert.deepEqual(result.scenes[2].risks, []);
  const preflight = storyboardCli(file, '--preflight');
  assert.equal(preflight.status, 0, preflight.stderr);
  assert.deepEqual(JSON.parse(preflight.stdout), result);
  assert.match(preflight.stderr, /1\/3.*03.*重点实看/);
  assert.doesNotMatch(preflight.stderr, /不能送审|补足原图/);
});

test('a large output can require priority review without a low crop height', async context => {
  const { dir, save } = await fixture(context);
  const art = 'original.png';
  const artSha256 = await save(art, PNG.sync.write(new PNG({ width: 1280, height: 720 })));
  const file = path.join(dir, 'board.json');
  await save('board.json', { shots: [{ id: '01', art, artSha256 }] });
  const uhd = await screenStoryboardCrops(file, '3840x2160');
  assert.deepEqual(uhd.scenes[0].risks, ['horizontal2x', 'horizontal3x']);
  assert.deepEqual(uhd.priorityReview, ['01']);
  const hd = await screenStoryboardCrops(file, '1280x720');
  assert.deepEqual(hd.priorityReview, []);
  assert.equal(hd.resolution.passed, false);
  assert.deepEqual(hd.needsUpscale, []);
  assert.deepEqual(hd.shotCounts, { total: 1, priorityReview: 0, below720: 0, horizontal2x: 0, horizontal3x: 0 });
  assert.equal(hd.visualReview, 'required');
});

test('storyboard screening uses the limiting edge, even when the original is wider than the output', async context => {
  const { dir, scene, save } = await fixture(context);
  const file = path.join(dir, 'board.json');
  await save('board.json', { shots: [{ id: '01', art: scene.source, artSha256: scene.sha256 }] });
  const square = await screenStoryboardCrops(file, '120x120');
  assert.deepEqual(square.scenes[0].nativeCrop, [90, 90]);
  assert.deepEqual(square.needsUpscale, ['01']);
  assert.deepEqual((await screenStoryboardCrops(file, '160x80')).scenes[0].nativeCrop, [160, 80]);
});

test('a stale, missing or ambiguous panel cannot silently pass as a full-size storyboard', async context => {
  const { dir, scene, save, enhanced } = await fixture(context);
  const file = path.join(dir, 'board.json');
  const shot = { id: '01', art: scene.source, artSha256: scene.sha256 };
  const check = async (changes: object, zoom?: number) => {
    await save('board.json', { shots: [{ ...shot, ...changes }] });
    return screenStoryboardCrops(file, '160x90', zoom);
  };
  await assert.rejects(check({ artSha256: enhanced }), /SHA-256/);
  await assert.rejects(check({ artSha256: undefined }), /01.*SHA-256/);
  await assert.rejects(check({ additionalFrames: [{ id: '02' }] }), /02.*单幅原图/);
  await assert.rejects(check({ additionalFrames: [shot] }), /Duplicate shot/);
  await assert.rejects(check({ maxZoom: 0.8 }), /01.*maxZoom/);
  await assert.rejects(check({}, NaN));
  await assert.rejects(check({}, Infinity));
});

test('cut screening follows the edit through additional poses and returns the tightest use of each original', async context => {
  const { dir, save, scene, enhanced } = await fixture(context);
  const file = path.join(dir, 'cuts.json'), sources = path.join(dir, 'visual/sources.json');
  const cutsSHA256 = await save('cuts.json', { frames: 24, segments: [
    { id: '39a', f: 0, end: 8, a: 1, b: 1.1 },
    { id: '39', f: 8, end: 16, a: 1.25, b: 1 },
    { id: '39a', f: 16, end: 24, a: 4 / 3, b: 1.1 },
  ] });
  const main = { key: '39', source: 'enhanced.png', sourceSha256: enhanced };
  const audit = () => screenCutCrops(file, '240x135', sources, dir, 24);
  await save('visual/sources.json', { records: [main] });
  await assert.rejects(audit(), /缺原图记录.*39a/);
  const pose = { key: '39a', source: scene.source, sourceSha256: scene.sha256, size: [480, 270] };
  const sourcesSHA256 = await save('visual/sources.json', [main, pose]);
  const report = await audit();
  assert.equal(report.cutsSHA256, cutsSHA256);
  assert.equal(report.sourcesSHA256, sourcesSHA256);
  assert.equal(report.cutCount, 3);
  assert.equal(report.artCount, 2);
  assert.deepEqual(report.resolution.failures.find(f => f.id === '39a')?.required, [1672, 941]);
  assert.deepEqual(report.scaleAtLeast2x, ['39a']);
  const first = report.scenes[0];
  assert.deepEqual(first.source, [160, 90]);
  assert.deepEqual(first.nativeCrop, [120, 68]);
  assert.equal(first.intervals.length, 2);
  assert.deepEqual(first.peak, { startFrame: 16, endFrame: 24, maxZoom: 4 / 3 });
  assert.equal(report.visualReview, 'required');
});

test('cut screening checks source identity, size and explicit zoom coverage', async context => {
  const { dir, save, scene, enhanced } = await fixture(context);
  const file = path.join(dir, 'cuts.json'), sources = path.join(dir, 'sources.json');
  const shot = { id: 'A', f: 0, end: 24 };
  const source = { key: 'A', source: scene.source, sourceSha256: scene.sha256, sourceSize: [160, 90] };
  const audit = () => screenCutCrops(file, '160x90', sources);
  await save('cuts.json', { fps: 24, frames: 24, list: [{ ...shot, z0: 1, z1: 1.2 }] });
  await assert.rejects(screenCutCrops(file, '160x90'), /--sources/);
  await save('sources.json', [source, source]);
  await assert.rejects(audit(), /重复画号/);
  await save('sources.json', [{ ...source, sourceSha256: enhanced }]);
  await assert.rejects(audit(), /SHA-256/);
  await save('sources.json', [{ ...source, sourceSize: [480, 270] }]);
  await assert.rejects(audit(), /A.*原图尺寸/);
  await save('sources.json', { records: [source] });
  assert.equal((await audit()).scenes[0].maxZoom, 1.2);
  await save('cuts.json', { fps: 24, frames: 24, list: [shot] });
  await assert.rejects(audit(), /A.*最大推近倍数/);
});

test('a scenes plan supplies its own originals and retains both shot and cut for the tightest reuse', async context => {
  const { dir, scene, enhanced, save } = await fixture(context);
  const file = path.join(dir, 'visual/plan.json');
  const grip = { id: '45', visualId: '45-0', art: scene.source, sha256: scene.sha256,
    frame: 0, endFrame: 8, keys: [[1, 50, 50], [1.1, 50, 50]] };
  const digest = await save('visual/plan.json', { fps: 24, frames: 24, scenes: [
    grip,
    { ...grip, id: '46', visualId: '46-0', art: 'enhanced.png', sha256: enhanced, frame: 8, endFrame: 16 },
    { ...grip, id: '46', visualId: '46-1', frame: 16, endFrame: 24, keys: [[1, 25, 50], [1.5, 60, 50], [1, 50, 50]] },
  ] });
  const report = await screenCutCrops(file, '240x135', undefined, dir);
  assert.equal(report.cutsSHA256, digest);
  assert.equal(report.sourcesSHA256, digest);
  assert.equal(report.cutCount, 3);
  assert.equal(report.artCount, 2);
  assert.deepEqual(report.scaleAtLeast2x, [scene.source]);
  assert.deepEqual(report.scenes[0].intervals.map(s => s.visualId), ['45-0', '46-1']);
  assert.deepEqual(report.scenes[0].peak, { shotId: '46', visualId: '46-1', startFrame: 16, endFrame: 24, maxZoom: 1.5 });
});

test('embedded source hashes bind the PNG and cannot be superseded by another source list', async context => {
  const { dir, scene, enhanced, save } = await fixture(context);
  const file = path.join(dir, 'plan.json'), sources = path.join(dir, 'sources.json');
  const cut = { id: '46', visualId: '46-1', art: scene.source, sha256: scene.sha256,
    frame: 0, endFrame: 24, keys: [[1, 50, 50], [1.25, 60, 50]] };
  await save('plan.json', { fps: 24, frames: 24, scenes: [cut] });
  assert.deepEqual((await screenCutCrops(file, '160x90')).scenes[0].source, [160, 90]);
  await save('sources.json', [{ key: cut.art, source: 'enhanced.png', sourceSha256: enhanced }]);
  await assert.rejects(screenCutCrops(file, '160x90', sources), /切镜表 SHA-256/);
  await save(cut.art, PNG.sync.write(new PNG({ width: 200, height: 100 })));
  await assert.rejects(screenCutCrops(file, '160x90'), /source\.png.*SHA-256/);
});

test('ranks the tightest displayed crop and measures native and enhanced inputs separately', async context => {
  const { dir, scene, enhanced, plan } = await fixture(context);
  await plan({ scenes: [{ ...scene, hi: 'enhanced.png', enhanced, enhancedSize: [480, 270] }] });
  const report = await screenCameraCrops(dir, '240x135');
  assert.deepEqual(report.counts, { below720: 5, horizontal2x: 3, horizontal3x: 1 });
  assert.deepEqual(report.resolution.failures[0].source, [160, 90]);
  assert.deepEqual(report.resolution.failures[0].required, [1672, 941]);
  assert.deepEqual(report.scenes[0], {
    id: '01', peakFrame: 2, seconds: 2 / 24,
    source: [160, 90], nativeCrop: [40, 23], nativeScaleX: 6,
    sampled: [480, 270], sampledCrop: [120, 68], sampledScaleX: 2,
  });
  assert.equal(report.frames[0].frame, 2);
  assert.match(report.frames[0].purpose, /01.*40×23/);
  assert.equal(report.visualReview, 'required');
});

test('uses actual displayed frames even when the highest zoom falls between frames', async context => {
  const { dir, scene, plan } = await fixture(context);
  scene.keys[1][0] = 0.375;
  await plan({});
  const { scenes: [worst] } = await screenCameraCrops(dir, '160x90');
  assert.equal(worst.peakFrame, 2);
  // At u=.5, smoothstep(.2)=.104. Crop ratio is .25 + .75*.104.
  assert.deepEqual(worst.nativeCrop, [52, 30]);
  assert.deepEqual(worst.sampledCrop, worst.nativeCrop);
});

test('reads frame/count timelines and checks redundant shot durations', async context => {
  const { dir, timing, plan, save } = await fixture(context);
  const audit = async (fields: object) => {
    const shots = [{ id: '01', frame: 0, count: 5, ...fields }];
    await plan({ timeline: await save('timeline.json', { ...timing, shots }) });
    return screenCameraCrops(dir, '160x90');
  };
  assert.equal((await audit({})).scenes[0].peakFrame, 2);
  await assert.rejects(audit({ frames: 4 }), /帧数/);
  await assert.rejects(audit({ startFrame: 0, endFrame: 5, count: 4 }), /帧数/);
});

test('honors staggered camera holds and explicit visual timing independently of the voice', async context => {
  const { dir, scene, plan, save } = await fixture(context);
  const shots = [{ id: '01', frame: 0, frames: 2 }, { id: '02', frame: 2, frames: 3 }];
  const scenes = [
    { ...scene, n: 3, keys: [[0, 1, 0.5, 0.5], [1, 1, 0.5, 0.5]] },
    { ...scene, id: '02', at: 3, n: 2 },
  ];
  const timing = { fps: 24, frames: 5, shots };
  await plan({ timeline: await save('timeline.json', timing), scenes });
  const staggered = await screenCameraCrops(dir, '160x90');
  assert.equal(staggered.scenes[0].id, '02');
  assert.equal(staggered.scenes[0].peakFrame, 3);
  assert.equal(staggered.scenes[0].nativeScaleX, 4);
  const visualShots = scenes.map(s => ({ id: s.id, startFrame: s.at, endFrame: s.at + s.n }));
  await plan({ timeline: await save('timeline.json', { ...timing, visualShots }), scenes });
  assert.equal((await screenCameraCrops(dir, '160x90')).counts.horizontal2x, 0);
  visualShots[0].endFrame--;
  await plan({ timeline: await save('timeline.json', { ...timing, visualShots }), scenes });
  await assert.rejects(screenCameraCrops(dir, '160x90'), /区间不符/);
});

test('fails closed on stale inputs, false enhancement sizes and incomplete or malformed moves', async context => {
  const { dir, scene, plan, enhanced, save, timing } = await fixture(context);
  const audit = () => screenCameraCrops(dir, '160x90');
  await plan({ scenes: [{ ...scene, sha256: enhanced }] });
  await assert.rejects(audit(), /SHA-256/);
  await plan({ scenes: [{ ...scene, hi: 'enhanced.png', enhancedSize: [320, 180], enhanced }] });
  await assert.rejects(audit(), /增强图尺寸/);
  await plan({ scenes: [{ ...scene, enhanced }] });
  await assert.rejects(audit(), /路径或哈希/);
  await plan({ scenes: [{ ...scene, n: 4 }] });
  await assert.rejects(audit(), /覆盖全片/);
  await plan({ scenes: [{ ...scene, keys: [...scene.keys, scene.keys[2]] }] });
  await assert.rejects(audit(), /递增/);
  const script = await save('visual/camera.ts', Buffer.from('const zoom = 1;'));
  await plan({ script });
  assert.equal((await audit()).cameraSHA256, script);
  await save('visual/camera.ts', Buffer.from('const zoom = 2;'));
  await assert.rejects(audit(), /相机脚本已更改/);
  await plan({});
  await save('timeline.json', { ...timing, fps: 30 });
  await assert.rejects(audit(), /时间线版本/);
});
