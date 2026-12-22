import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { summarizeFoleySources } from './foley-sources.js';

test('57-A counts a recording once per event across layers and aliases, while preserving the primary tally', () => {
  const effects = (id: string, file: string, layers: unknown[]) => ({ track: 'effects', id, file, layers });
  const plan = { fps: 24, events: [
    effects('finger', 'cloth', [{ material: 'cloth' }, { material: 'cloth' }]),
    effects('thanks', 'cloth', []),
    effects('turn', 'step', [{ material: 'cloth' }]),
    effects('mask', 'leather', [{ material: 'glove' }]),
    effects('roof', 'tile', Array.from({ length: 126 }, () => ({ material: 'tile' }))),
    effects('unknown', 'tap', [{ gain: 1 }]),
    { track: 'music', id: 'score', file: 'cloth' },
  ] };
  const aliases = { glove: 'leather', leather: 'cloth' };
  const report = summarizeFoleySources(plan, { aliases });
  assert.equal(report.effects, 6);
  assert.deepEqual(report.sourceReuse, [{ file: 'cloth', count: 2, ids: ['finger', 'thanks'] }]);
  assert.deepEqual(summarizeFoleySources(plan).materialReuse[0].ids, ['finger', 'thanks', 'turn']);
  assert.deepEqual(report.materialReuse, [{ file: 'cloth', count: 4, ids: ['finger', 'thanks', 'turn', 'mask'] }]);
  assert.deepEqual(report.layerCounts[0], { id: 'roof', layers: 126 });
  assert.deepEqual(report.missingDetails, ['thanks', 'unknown']);
  assert.equal(report.listeningReview, 'required');
  assert.throws(() => summarizeFoleySources(plan, { aliases: { glove: 'leather', leather: 'glove' } }), /循环/);
});

const plan = { fps: 24, duration: 10, events: [
  { track: 'effects', id: 'tap', file: 'tap', source: 'foley/tap.wav', start: 2 },
  { track: 'effects', id: 'kick', file: 'kick', source: 'hero/kick.wav', start: 4 },
] };
const tap = { id: 'tap', file: 'tap.wav', start: 2, layers: [{ id: 21 }], sources: ['21'] };
const kick = { id: 'kick', file: 'kick.wav', start: 4, layers: [{ id: 33 }], sources: [{ id: '33', sha256: 'hash' }] };

test('reject mismatched layer manifests before counting source use', () => {
  const audit = (...events: unknown[]) => summarizeFoleySources(plan, { layers: [{ events }] });
  assert.throws(() => audit(tap, tap), /重复/);
  assert.throws(() => audit({ ...tap, id: 'old' }), /缺少/);
  assert.throws(() => audit({ ...tap, file: 'wrong.wav' }), /source/);
  assert.throws(() => audit({ ...tap, start: 2.1 }), /起点/);
  assert.throws(() => summarizeFoleySources(plan, { layers: [{ fps: 30, events: [tap] }] }), /帧率/);
  assert.deepEqual(audit(kick).missingDetails, ['tap']);
  const embedded = { ...plan, events: [{ ...plan.events[0], layers: [{ material: 'wood' }] }] };
  assert.throws(() => summarizeFoleySources(embedded, { layers: [{ events: [tap] }] }), /重复提供声层/);
  const sourcesOnly = { id: 'tap', sources: ['wood'] };
  assert.deepEqual(summarizeFoleySources(embedded, { layers: [{ events: [sourcesOnly] }] }).layerCounts,
    [{ id: 'tap', layers: 1 }]);
});

test('CLI reads multiple 57-A style manifests and an ambience timeline without requiring changes to the mix plan', t => {
  const dir = mkdtempSync(join(tmpdir(), 'foley-sources-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const script = fileURLToPath(new URL('./check-action-timing.ts', import.meta.url));
  const save = (name: string, value: unknown) => {
    const file = join(dir, name + '.json');
    writeFileSync(file, JSON.stringify(value));
    return file;
  };
  const alias = save('aliases', { 33: 21 });
  const cli = (...args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', script, ...args], { encoding: 'utf8' });
  const result = cli('--list-reuse', save('plan', plan), '--layers', save('a', { events: [tap] }),
    '--layers', save('b', { events: [kick] }), '--aliases', alias, '--ambience',
    save('ambience', { fps: 24, duration: 10, beds: [{ from: 0, to: 4, material: 'wind' }] }));
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.sourceReuse, []);
  assert.deepEqual(report.materialReuse, [{ file: '21', count: 2, ids: ['tap', 'kick'] }]);
  assert.deepEqual(report.missingDetails, []);
  assert.equal(report.ambience.byMaterial[0].percent, 40);
  assert.deepEqual(report.ambience.overall.longestRun, { startFrame: 0, endFrame: 96, seconds: 4 });
  assert.equal(cli('words.json', 'actions.json', '--aliases', alias).status, 1);
});
