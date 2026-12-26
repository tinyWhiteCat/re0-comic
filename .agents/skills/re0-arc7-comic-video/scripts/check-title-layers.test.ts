import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { checkTitleLayers, compareOutro } from './check-title-layers.js';

function mark(scale: number, padding = 0, latin = true) {
  const image = new PNG({ width: 160 * scale + padding, height: 56 * scale + padding });
  // Thin marks at the edges keep the same bounds even if the caption is lost.
  for (let y = 0; y < 56; y++) {
    for (let x = 0; x < 160; x++) {
      if (x % 159 && !(y < 45 && x % 13 < 5) && !(latin && y === 50 && x > 45 && x < 114)) continue;
      for (let a = 0; a < scale; a++) {
        for (let b = 0; b < scale; b++) {
          const index = (y * scale + a + padding) * image.width + x * scale + b + padding;
          image.data[index * 4 + 3] = 255;
        }
      }
    }
  }
  return image;
}

test('outro comparison ignores transparent padding and uniform changes of size', () => {
  const result = compareOutro(mark(3), mark(2, 35));
  assert.deepEqual(result.warnings, []);
  assert.equal(result.bounds.left, 35);
  assert.equal(result.bounds.top, 35);
  assert.equal(result.difference, 0);
});

test('section 82 keeps the same artwork but moves the V4 mark down in the V5 overlay', () => {
  const source = mark(2);
  const layer = new PNG({ width: 1920, height: 1080 });
  const x = layer.width - source.width - 54, y = layer.height - source.height - 240;
  PNG.bitblt(source, layer, 0, 0, source.width, source.height, x, y);
  layer.data[layer.data.length - 1] = 27; // Faint pixels outside the visible mark do not set the margin.
  const legacy = compareOutro(source, layer);
  assert.deepEqual(legacy.warnings, []);
  assert.equal('placement' in legacy, false);
  const high = compareOutro(source, layer, { expectedMargin: 54 });
  assert.match(high.warnings.join(' '), /右边 54.*底边 240.*54/);
  const fixed = compareOutro(source, layer, { expectedMargin: 54, offsetY: 186 });
  assert.deepEqual(fixed.warnings, []);
  assert.deepEqual(fixed.bounds, legacy.bounds);
  assert.deepEqual(fixed.placement?.bounds, {
    left: x, top: y + 186, width: source.width, height: source.height, marginRight: 54, marginBottom: 54,
  });
});

test('placement checks both margins and detects clipping on the opposite edges', () => {
  const source = mark(1), padded = mark(1, 12);
  const shifted = compareOutro(source, padded, { expectedMargin: 5, offsetX: -4, offsetY: -5 });
  assert.match(shifted.warnings.join(' '), /右边 4.*底边 5/);
  assert.deepEqual(compareOutro(source, padded, { expectedMargin: 5, offsetX: -5, offsetY: -5 }).warnings, []);
  const clipped = compareOutro(source, padded, { expectedMargin: 13, offsetX: -13, offsetY: -13 });
  assert.match(clipped.warnings.join(' '), /裁切/);
  assert.throws(() => compareOutro(source, padded, { expectedMargin: -1 }), /expected-margin/);
  assert.throws(() => compareOutro(source, padded, { expectedMargin: 0, offsetY: 0.5 }), /偏移量/);
});

test('detects a replacement, an empty layer and a missing English line independently', () => {
  const source = mark(2);
  const missing = compareOutro(source, mark(1, 0, false));
  assert.equal(missing.warnings.length, 1);
  assert.match(missing.warnings[0], /英文/);
  const other = mark(1);
  other.data.fill(255);
  assert.match(compareOutro(source, other).warnings.join(' '), /轮廓/);
  other.data.fill(0);
  assert.throws(() => compareOutro(source, other), /没有可见笔画/);
});

test('the current layer must match both records and the original must be from the archive', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 're0-titles-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, 'titles'));
  await mkdir(path.join(dir, 'visual'));
  const data = PNG.sync.write(mark(1));
  const sha256 = createHash('sha256').update(data).digest('hex');
  const source = path.join(dir, 'titles/outro.png');
  const assets = path.join(dir, 'titles/title-assets.json');
  const manifest = path.join(dir, 'visual/manifest.json');
  await writeFile(source, data);
  await writeFile(path.join(dir, 'titles/intro.png'), data);
  await writeFile(assets, JSON.stringify({ intro: { sha256 }, outro: { sha256 } }));
  await writeFile(manifest, JSON.stringify({ intro: sha256, outro: 'stale' }));
  await assert.rejects(checkTitleLayers(dir, source), /outro.png/);
  await writeFile(manifest, JSON.stringify({ intro: sha256, outro: sha256 }));
  await assert.rejects(checkTitleLayers(dir, source), /源文件/);
  for (const [key, reason] of [['outro', /sources\.outro/], ['mark', /sources\.mark/], ['outroPlaced', /声明复用/]] as const) {
    const sources = { [key]: { sha256: 'stale' } };
    await writeFile(assets, JSON.stringify({ intro: { sha256 }, outro: { sha256 }, sources }));
    await assert.rejects(checkTitleLayers(dir, source), reason);
  }
  await writeFile(assets, JSON.stringify({ intro: { sha256: 'stale' }, outro: { sha256 } }));
  await assert.rejects(checkTitleLayers(dir, source), /intro.png/);
});
