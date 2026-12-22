import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkImageReferences } from './check-image-references.js';

test('reference matching is by file content for each selected job, independent of path or prompt', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 're0-refs-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const base = path.join(dir, 'jobs'), blade = path.join(dir, 'blade.png'), pose = path.join(dir, 'pose.png');
  await mkdir(base);
  await writeFile(blade, 'curved');
  await writeFile(pose, 'pose');
  await writeFile(path.join(base, 'blade.png'), 'triangle');
  await writeFile(path.join(base, 'renamed.png'), 'curved');
  const jobs = [
    { candidate: 29, referenceImages: ['../pose.png', 'blade.png'], prompt: blade },
    { candidate: '29b', refs: ['renamed.png', '../pose.png'] },
    { candidate: 30, refs: ['renamed.png'] },
  ];
  const result = checkImageReferences(jobs, [blade, pose], [], base);
  assert.equal(result.passed, false);
  assert.deepEqual(result.checks.map(c => c.missing), [[blade], [], [pose]]);
  assert.equal(checkImageReferences({ refs: ['renamed.png'] }, [blade], [], base).passed, true);
  assert.throws(() => checkImageReferences({ refs: ['missing.png'] }, [blade], [], base), /missing.png/);
  await writeFile(path.join(dir, 'jobs.json'), JSON.stringify(jobs));
  const script = fileURLToPath(new URL('./check-image-references.ts', import.meta.url));
  const cli = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), script, 'jobs.json',
    '--base', 'jobs', '--candidate', '29', '--candidate', '29b', '--require', 'blade.png', '--require', 'pose.png'],
    { cwd: dir, encoding: 'utf8' });
  assert.equal(cli.status, 2, cli.stderr);
  assert.deepEqual(JSON.parse(cli.stdout).checks.map((c: { missing: string[] }) => c.missing), [['blade.png'], []]);
});

test('an approved reference and a renamed obsolete costume can occur together in just one candidate', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 're0-costume-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, 'shots'));
  for (const [file, content] of Object.entries({
    'current.png': 'island', 'old.png': 'former', 'shots/copy.png': 'former', 'shots/pose.png': 'pose',
  })) await writeFile(path.join(dir, file), content);
  const jobs = [
    { candidate: 'close', request: { referenced_image_paths: ['../current.png', 'copy.png', 'pose.png'] } },
    { candidate: 'wide', input: { refs: ['../current.png', 'pose.png'] } },
  ];
  await writeFile(path.join(dir, 'jobs.json'), JSON.stringify(jobs));
  const cli = fileURLToPath(new URL('./check-image-references.ts', import.meta.url));
  const run = (...args: string[]) => spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), cli,
    'jobs.json', '--base', 'shots', '--require', 'current.png', '--forbid', 'old.png', ...args],
    { cwd: dir, encoding: 'utf8' });
  const mixed = run();
  assert.equal(mixed.status, 2, mixed.stderr);
  const report = JSON.parse(mixed.stdout);
  assert.equal(report.passed, false);
  assert.deepEqual(report.checks[0].missing, []);
  assert.deepEqual(report.checks[0].conflicts, ['copy.png']);
  assert.deepEqual(report.checks[1].conflicts, []);
  assert.equal(run('--candidate', 'wide').status, 0);
  assert.equal(run('--forbid', 'current.png').status, 1);
  assert.equal(run('--require', 'shots/copy.png').status, 1);
});

test('raw image generation requests keep their own reference paths and reject competing fields', () => {
  const file = fileURLToPath(import.meta.url);
  const request = { prompt: '街景', referenced_image_paths: [path.basename(file)], transparent_background: false };
  const result = checkImageReferences(request, [file], [], path.dirname(file));
  assert.equal(result.passed, true);
  assert.deepEqual(result.checks[0]?.actual.map(item => item.file), request.referenced_image_paths);
  const missing = checkImageReferences({ prompt: file, referenced_image_paths: [] }, [file]);
  assert.deepEqual(missing.checks[0]?.missing, [file]);
  for (const extra of [{ refs: [file] }, { referenceImages: [] }, { refs: null, referenceImages: [file] }]) {
    assert.throws(() => checkImageReferences({ ...request, ...extra }, [file]), /只用其中一个/);
  }
  assert.throws(() => checkImageReferences({ referenced_image_paths: file }, [file]), /referenced_image_paths/);
  assert.throws(() => checkImageReferences({ request, input: request }, [file]), /只用其中一个/);
  assert.throws(() => checkImageReferences({ ...request, input: request }, [file]), /只用其中一个/);
  const wrapped = checkImageReferences({ request: { refs: [] }, references: [file] }, [file]);
  assert.deepEqual(wrapped.checks[0]?.missing, [file]);
});

test('empty, unknown or ambiguous selections cannot pass', () => {
  const file = fileURLToPath(import.meta.url);
  assert.throws(() => checkImageReferences([], [file]), /清单为空/);
  assert.throws(() => checkImageReferences({}, []), /--require/);
  assert.throws(() => checkImageReferences({ prompt: file }, [file]), /referenceImages/);
  assert.throws(() => checkImageReferences({ refs: [file], referenceImages: [] }, [file]), /只用其中一个/);
  assert.throws(() => checkImageReferences({ refs: [file] }, [file], ['29']), /找不到候选/);
  assert.throws(() => checkImageReferences([{ candidate: 29 }, { candidate: '29' }], [file]), /编号重复/);
});
