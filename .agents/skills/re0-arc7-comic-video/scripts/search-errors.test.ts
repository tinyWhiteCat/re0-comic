import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { searchErrorCatalog } from './search-errors.js';

test('filters error catalog by stage alias and keywords within a compact context budget', async () => {
  const compact = await searchErrorCatalog({ section: 'storyboard', queries: ['掌击', '握姿'] });
  assert.ok(compact.totalMatched >= 1);
  assert.ok(compact.bytes < 6000, `expected compact output < 6000 bytes, got ${compact.bytes}`);
  assert.match(compact.text, /定位/);

  const full = await searchErrorCatalog({ section: 'storyboard', queries: ['握姿'], full: true, limit: 1 });
  assert.equal(full.shown, 1);
  assert.ok(full.bytes > compact.bytes / Math.max(1, compact.shown));

  const voice = await searchErrorCatalog({ section: 'voice', queries: ['片头'] });
  assert.ok(voice.totalMatched >= 1);
  assert.ok(voice.entries.every(e => e.section === '配音、对齐与混音'));
});

test('action and effects searches lead to the relevant repair in the section 53 notes', async () => {
  for (const [query, heading] of [['脚形', '两版实测'], ['速度感', '迎面近景与三次格挡'], ['瓦旋', '瓦旋烟尘与冲击']]) {
    const result = await searchErrorCatalog({ section: 'visuals', queries: [query] });
    assert.ok(result.text.includes('section53/retrospective.md#' + heading), query);
  }
});

test('rejects unknown error catalog section names cleanly', async () => {
  await assert.rejects(searchErrorCatalog({ section: 'nonexistent' }), /未知错题分类/);
});

test('compact results retain the matching late case and its full review link', async () => {
  for (const [query, anchor] of [
    ['画面提前', '动作和切点'], ['369 帧', '动作和切点'], ['长镜头', '第-19-镜的哭声'], ['悬瓦阶梯', '分镜返修'],
  ] as const) {
    const compact = await searchErrorCatalog({ queries: [query] });
    assert.ok(compact.text.includes(query));
    assert.ok(compact.text.includes(`(section52/retrospective.md#${anchor})`));
    assert.doesNotMatch(compact.text, /section(?:45|47)\//);
  }
  for (const query of ['第 52 节', 'SECTION52']) {
    const result = await searchErrorCatalog({ queries: [query] });
    assert.equal(result.text.split('\n## [').filter(row => row.includes('section52/')).length, result.shown);
    assert.ok(result.bytes < 6000);
  }
});

test('matches grouped citations by section and preserves full and unfiltered output', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'search-errors-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const catalogFile = path.join(dir, 'catalog.md');
  const source = '第 10 节初试。第 11 节' + '逐镜核对。'.repeat(60) +
    '确认转场。 [十](section10/a.md) · [十一](section11/b.md) · [十二](section12/c.md)';
  await writeFile(catalogFile, `## 分镜与生图\n| 返修 | 画面 | ${source} |\n`);
  const result = await searchErrorCatalog({ catalogFile, queries: ['转场', 'section11'] });
  assert.match(result.text, /确认转场。 \[十一\]\(section11\/b.md\)/);
  assert.doesNotMatch(result.text, /初试|section10|section12/);
  assert.match((await searchErrorCatalog({ catalogFile, queries: ['section12'] })).text, /\[十二\]\(section12\/c.md\)/);
  assert.match((await searchErrorCatalog({ catalogFile })).text, /第 10 节初试/);
  const full = await searchErrorCatalog({ catalogFile, queries: ['转场'], full: true });
  assert.ok(full.text.includes(source));
  assert.deepEqual(result.entries, full.entries);
});
