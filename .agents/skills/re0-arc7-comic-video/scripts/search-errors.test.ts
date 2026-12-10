import assert from 'node:assert/strict';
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

test('rejects unknown error catalog section names cleanly', async () => {
  await assert.rejects(searchErrorCatalog({ section: 'nonexistent' }), /未知错题分类/);
});
