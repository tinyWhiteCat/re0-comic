import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkMotionBudget } from './check-motion-budget.js';

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

test('catches lazy all-Ken-Burns visual plans with 1.01-1.08 smoothstep drifts and frozen long shots', () => {
  const lazyPlan = {
    episode: 'chapter070-section48-sample',
    fps: 24,
    shots: [
      {
        shotId: '01', durationSec: 3.0,
        camera: { startZoom: 1.0, endZoom: 1.05, easing: 'smoothstep' },
        rationale: '片头轻推。',
      },
      {
        shotId: '02', durationSec: 12.6,
        camera: { startZoom: 1.07, endZoom: 1.08, easing: 'smoothstep' },
        rationale: '回忆平推。',
      },
      {
        shotId: '03', durationSec: 5.2,
        camera: { startZoom: 1.01, endZoom: 1.04, easing: 'smoothstep' },
        rationale: '侧面轻推。',
      },
      {
        shotId: '04', durationSec: 6.1,
        camera: { startZoom: 1.02, endZoom: 1.07, easing: 'smoothstep' },
        rationale: '查看血迹。',
      },
      {
        shotId: '06', durationSec: 5.5,
        camera: { startZoom: 1.02, endZoom: 1.05, easing: 'smoothstep' },
        rationale: '角色高光：快速收稳在少年的手与路伊单掌。',
      },
    ],
  };

  const report = checkMotionBudget(lazyPlan);
  assert.equal(report.passed, false);
  const codes = new Set(report.issues.map(i => i.code));
  assert.ok(codes.has('lazy-highlight'), 'flags highlight shot doing only 3% smoothstep zoom on 1 PNG');
  assert.ok(codes.has('ken-burns-monopoly'), 'flags 100% pure single-image pan/zoom plan');
  assert.ok(codes.has('ken-burns-streak'), 'flags >2 consecutive static Ken-Burns shots');
  assert.ok(codes.has('monotonous-camera'), 'flags monotonous <=9% smoothstep zooms');
  assert.ok(codes.has('wax-figure-long-shot'), 'flags 12.6s character shot with zero blinks or pose changes');
});

test('catches perfunctory VFX (fade before contact and weapon clash while character hand stays frozen)', () => {
  const report = checkMotionBudget({
    fps: 24,
    shots: [
      {
        shotId: '16', tier: 'A', durationSec: 4.0,
        poseCount: 1,
        cameraCurve: 'multi-key',
        vfxLayers: [{ kind: 'projectile', behavior: '冰块接近刀刃时提前淡出' }],
      },
      {
        shotId: '21', tier: 'S', durationSec: 5.0,
        poseCount: 1,
        cameraCurve: 'impact-shake',
        hitStopFrames: 2,
        vfxLayers: [{ kind: 'clash', contactFrame: 60, aftermath: '冰屑向两侧迸散' }],
      },
    ],
  });
  assert.equal(report.passed, false);
  const messages = report.issues.map(i => i.message).join('\n');
  assert.match(messages, /16.*提前淡出/);
  assert.match(messages, /16.*contactFrame.*aftermath/);
  assert.match(messages, /21.*手臂静止只闪特效/);
  assert.match(messages, /21.*S 级高光镜/);

  // Rejects spoofing poseCount with duplicate image paths or hashes.
  const spoofed = checkMotionBudget({
    fps: 24,
    shots: [{
      shotId: '12', tier: 'S', durationSec: 4.0,
      poseCount: 2, poseFiles: ['12.png', '12.png'],
      cameraCurve: 'impact-shake', hitStopFrames: 2,
      vfxLayers: [{ kind: 'magic-expand', contactFrame: 30, aftermath: '冰雾扩散' }],
    }],
  });
  assert.equal(spoofed.passed, false);
  assert.match(spoofed.issues[0]!.message, /poseFiles 存在重复或不足/);
});

test('passes a balanced S/A/B tiered episode plan with layered action, impact curves, and micro-acting', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 're0-motion-'));
  dirs.push(dir);
  const boardFile = path.join(dir, 'storyboard.json');
  const planFile = path.join(dir, 'motion-budget.json');

  await writeFile(boardFile, JSON.stringify({
    visualDesign: {
      highlights: [{ id: 'hl-1', character: '艾米莉娅', setupShotId: '11', climaxShotId: '12' }],
    },
  }));

  const goodPlan = {
    episode: 'chapter070-section92',
    fps: 24,
    shots: [
      { shotId: '01', tier: 'B', durationSec: 3.2, camera: { startZoom: 1.0, endZoom: 1.04, curve: 'uniform-smoothstep' } },
      { shotId: '02', tier: 'B', durationSec: 5.4, microActing: ['blink', 'hair-cloth'], camera: { startZoom: 1.0, endZoom: 1.0, curve: 'locked-hold' } },
      { shotId: '03', tier: 'A', durationSec: 4.2, poseCount: 2, characterLayers: ['right-sword-arm'], camera: { startZoom: 1.02, endZoom: 1.15, curve: 'punch-in' } },
      { shotId: '04', tier: 'B', durationSec: 6.0, emptySceneHold: true, camera: { startZoom: 1.12, endZoom: 1.0, curve: 'multi-key' } },
      { shotId: '11', tier: 'A', durationSec: 3.8, poseCount: 2, microActing: ['gaze'], camera: { startZoom: 1.0, endZoom: 1.14, curve: 'punch-in' } },
      {
        shotId: '12', tier: 'S', durationSec: 4.8,
        poseCount: 3,
        characterLayers: ['emilia-arms', 'hair-ribbons'],
        camera: { startZoom: 1.0, endZoom: 1.22, curve: 'impact-shake', hitStopFrames: 2, shakeFrames: 5 },
        vfxLayers: [{ kind: 'magic-expand', anticipationFrame: 12, contactFrame: 38, aftermath: '霜浪越过靴尖冲向镜头，冰晶散落' }],
      },
      { shotId: '13', tier: 'B', durationSec: 4.0, microActing: ['blink'], camera: { startZoom: 1.04, endZoom: 1.0, curve: 'locked-hold' } },
      {
        shotId: '21', tier: 'S', durationSec: 8.5,
        poseCount: 4,
        characterLayers: ['left-arm-sword', 'right-arm-sword', 'winged-blade'],
        camera: { startZoom: 1.02, endZoom: 1.18, curve: 'hard-cut-combo', hitStopFrames: 1, shakeFrames: 4 },
        vfxLayers: [{ kind: 'clash', anticipationFrame: 50, contactFrame: 60, aftermath: '十次碰刀碎冰飞溅与刀锋偏转' }],
      },
    ],
  };
  await writeFile(planFile, JSON.stringify(goodPlan));

  const script = fileURLToPath(new URL('./check-motion-budget.ts', import.meta.url));
  const cli = spawnSync(process.execPath, ['--import', 'tsx', script, planFile, '--storyboard', boardFile], { encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
  const report = JSON.parse(cli.stdout);
  assert.equal(report.passed, true);
  assert.equal(report.highlightShots, 2);
  assert.ok(report.pureKenBurnsRatio <= 0.4);
});
