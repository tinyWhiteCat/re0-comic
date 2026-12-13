import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { checkReleasePackage } from './check-release-package.js';

const cli = fileURLToPath(new URL('./check-release-package.ts', import.meta.url));
const files = ['封面_4x3.png', '封面_16x9.png', '发布文案.txt', '最终分镜稿.pdf'];
const draftContent = '私密测试文案';
const directories: string[] = [];
const makePng = (width: number, height: number) => PNG.sync.write(new PNG({ width, height }));
const cover43 = makePng(1280, 960);
const cover169 = makePng(1280, 720);

function runCli(...args: string[]) {
  return spawnSync(process.execPath, ['--import', 'tsx', cli, ...args], { encoding: 'utf8' });
}

function digest(file: string) {
  const data = readFileSync(file);
  return { bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') };
}

afterEach(() => {
  for (const dir of directories.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function setup() {
  const dir = mkdtempSync(path.join(tmpdir(), 're0-release-package-'));
  directories.push(dir);
  const archive = path.join(dir, '发布素材.zip');
  const write = (name: string, data: string | Buffer) => writeFileSync(path.join(dir, name), data);
  write(files[0], cover43);
  write(files[1], cover169);
  write(files[2], draftContent);
  write(files[3], '%PDF-1.7\n%%EOF\n');
  const zip = (entries = files) => {
    const result = spawnSync('zip', ['-q', '-0', archive, ...entries], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return archive;
  };
  return { archive, dir, write, zip };
}

test('checks the four release files and prints the check scope without exposing copy', async () => {
  const f = setup();
  const archive = f.zip([files[3], files[2], files[0], files[1]]);
  const result = runCli(archive);
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout, new RegExp(draftContent));
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.entries, files);
  assert.deepEqual({ sha256: report.sha256, bytes: report.bytes }, digest(archive));
  assert.deepEqual(report.files, files.map(name => ({ name, ...digest(path.join(f.dir, name)) })));
  assert.equal(report.passed, true);
  assert.ok(report.manualReview.some((item: string) => item.includes('tags')));
});

test('rejects a covers-only ZIP even when its SHA-256 matches', async () => {
  const f = setup();
  const archive = f.zip(files.slice(0, 2));
  await assert.rejects(checkReleasePackage(archive, { expectedSha256: digest(archive).sha256 }),
    /必须各有一份.*发布文案\.txt.*最终分镜稿\.pdf/);
});

test('rejects a different valid ZIP with the same name and size before sending', async () => {
  const f = setup();
  const title = 'Re0帝国篇解说 第56-A节｜';
  f.write(files[2], title + '采用稿');
  const archive = f.zip();
  const approved = digest(archive);
  const result = runCli('--strict-bilibili', '--expected-sha256', approved.sha256.toUpperCase(), archive);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).sha256, approved.sha256);

  f.write(files[2], title + '候选稿');
  const other = await checkReleasePackage(f.zip(), { strictBilibili: true });
  assert.equal(other.bytes, approved.bytes);
  assert.notEqual(other.sha256, approved.sha256);
  const rejected = runCli(archive, '--expected-sha256', approved.sha256);
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /SHA-256.*不一致/);
  assert.equal(rejected.stdout, '');
});

test('rejects malformed, missing and duplicate expected hashes', async () => {
  const f = setup();
  const archive = f.zip();
  for (const expectedSha256 of ['', 'a'.repeat(63), 'f'.repeat(65), 'x'.repeat(64)]) {
    await assert.rejects(checkReleasePackage(archive, { expectedSha256 }), /64 位十六进制/);
  }
  const flag = '--expected-sha256';
  const { sha256 } = digest(archive);
  for (const args of [[flag], [flag, ''], [flag, sha256, flag, sha256]]) {
    const result = runCli(archive, ...args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /--expected-sha256/);
  }
});

test('rejects an otherwise valid package that includes the internal Section 13 files', async () => {
  const f = setup();
  const extras = ['cover-4x3.jpg', 'subtitles.ass', 'narration.txt', 'manifest.json'];
  for (const name of extras) f.write(name, 'internal');
  await assert.rejects(checkReleasePackage(f.zip([...files, ...extras])), /移除其他条目/);
});

test('rejects missing entries, root directories and duplicate names', async () => {
  const missing = setup();
  await assert.rejects(checkReleasePackage(missing.zip(files.slice(0, 3))), /必须各有一份.*最终分镜稿\.pdf/);

  const directory = setup();
  rmSync(path.join(directory.dir, files[0]));
  mkdirSync(path.join(directory.dir, files[0]));
  await assert.rejects(checkReleasePackage(directory.zip()), /必须各有一份/);

  const duplicate = setup();
  const alias = '发布复件.txt';
  duplicate.write(alias, '另一个条目');
  const archive = duplicate.zip([...files, alias]);
  const bytes = readFileSync(archive);
  const aliasBytes = Buffer.from(alias);
  const expectedBytes = Buffer.from(files[2]);
  assert.equal(aliasBytes.length, expectedBytes.length);
  const local = bytes.indexOf(aliasBytes);
  const central = bytes.indexOf(aliasBytes, local + aliasBytes.length);
  assert.ok(local >= 0 && central > local);
  expectedBytes.copy(bytes, local);
  expectedBytes.copy(bytes, central);
  writeFileSync(archive, bytes);
  await assert.rejects(checkReleasePackage(archive), /必须各有一份/);
});

test('rejects truncated archives and changed bytes with an intact ZIP directory', async () => {
  const truncated = setup();
  const incomplete = truncated.zip();
  writeFileSync(incomplete, readFileSync(incomplete).subarray(0, -22));
  await assert.rejects(checkReleasePackage(incomplete), /ZIP/);

  const damaged = setup();
  const archive = damaged.zip();
  const bytes = readFileSync(archive);
  const offset = bytes.indexOf(Buffer.from(draftContent));
  assert.ok(offset >= 0);
  bytes[offset] ^= 1;
  writeFileSync(archive, bytes);
  await assert.rejects(checkReleasePackage(archive), /ZIP 完整性检查失败/);
});

test('rejects an incorrect cover format or dimensions', async () => {
  const format = setup();
  format.write(files[0], '不是图片');
  await assert.rejects(checkReleasePackage(format.zip()), /PNG 文件头/);

  const dimensions = setup();
  dimensions.write(files[1], cover43);
  await assert.rejects(checkReleasePackage(dimensions.zip()), /1280×720/);
});

test('rejects blank copy and incomplete UTF-8 without exposing the copy', async () => {
  const blank = setup();
  blank.write(files[2], '\uFEFF \t\n');
  await assert.rejects(checkReleasePackage(blank.zip()), /不能为空/);

  const invalid = setup();
  invalid.write(files[2], Buffer.concat([Buffer.from(draftContent), Buffer.from([0xe4, 0xb8])]));
  await assert.rejects(checkReleasePackage(invalid.zip()), { message: '发布文案.txt 应使用 UTF-8 编码。' });
});

test('strict copy accepts the published example and rejects multiple Bilibili titles', async () => {
  const f = setup();
  const defaults = readFileSync(new URL('../references/production-defaults.md', import.meta.url), 'utf8');
  const example = defaults.match(/^```text\n(B站视频标题\n[\s\S]+?)\n```$/m)?.[1];
  assert.ok(example);
  f.write(files[2], example);
  assert.equal((await checkReleasePackage(f.zip(), { strictBilibili: true })).passed, true);
  f.write(files[2], example + '\nRe0帝国篇解说 第11节｜备选标题');
  await assert.rejects(checkReleasePackage(f.zip(), { strictBilibili: true }), /仅有一条.*B站标题/);
});

test('rejects files renamed to PDF without a PDF header', async () => {
  const f = setup();
  f.write(files[3], '<html>分镜稿</html>');
  await assert.rejects(checkReleasePackage(f.zip()), /最终分镜稿\.pdf 缺少有效的 PDF 文件头/);
});

test('validates deflate-compressed UTF-8 archives and optional strict Bilibili title format', async () => {
  const f = setup();
  f.write(files[2], 'Re0帝国篇解说 第48节｜魔都的觉醒\n\n简介正文\n');
  const deflated = path.join(f.dir, 'deflated.zip');
  const zipped = spawnSync('zip', ['-q', '-6', deflated, ...files], { cwd: f.dir, encoding: 'utf8' });
  assert.equal(zipped.status, 0, zipped.stderr);
  const pass = await checkReleasePackage(deflated, { strictBilibili: true });
  assert.equal(pass.passed, true);
  assert.deepEqual(pass.files, files.map(name => ({ name, ...digest(path.join(f.dir, name)) })));

  const invalidTitle = setup();
  invalidTitle.write(files[2], '第48节 随便写的标题');
  const archive = invalidTitle.zip();
  await assert.rejects(checkReleasePackage(archive, { strictBilibili: true }), /B站标题/);
  const rejected = runCli('--expected-sha256', digest(archive).sha256, '--strict-bilibili', archive);
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /B站标题/);
});

test('strict titles require two leading digits and retain episode branches', async () => {
  const f = setup();
  const verify = (id: string) => {
    f.write(files[2], `Re0帝国篇解说 第${id}节｜标题\n`);
    return checkReleasePackage(f.zip(), { strictBilibili: true });
  };
  for (const id of ['05', '54-A', '54B', '100']) assert.equal((await verify(id)).passed, true);
  for (const id of ['1A', 'AA', '--', '54-']) await assert.rejects(verify(id), /B站标题/);
});
