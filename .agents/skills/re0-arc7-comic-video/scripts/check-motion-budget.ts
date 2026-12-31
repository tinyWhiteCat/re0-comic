import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';

const label = z.string().trim().min(1);
const nonneg = z.int().nonnegative();
const posNum = z.number().positive();

const cameraSchema = z.object({
  startZoom: z.number().min(1).optional(),
  endZoom: z.number().min(1).optional(),
  easing: z.string().optional(),
  curve: z.enum(['uniform-smoothstep', 'punch-in', 'whip-pan', 'impact-shake', 'multi-key', 'hard-cut-combo', 'locked-hold']).optional(),
  keys: z.array(z.unknown()).optional(),
  hitStopFrames: nonneg.optional(),
  shakeFrames: nonneg.optional(),
}).passthrough();

const vfxLayerSchema = z.object({
  kind: z.enum(['projectile', 'strike', 'beam', 'explosion', 'clash', 'magic-expand', 'environment', 'lighting', 'debris']),
  anticipationFrame: nonneg.optional(),
  contactFrame: nonneg.optional(),
  aftermath: label.optional(),
  behavior: z.string().optional(),
}).passthrough();

const shotPlanSchema = z.object({
  shotId: label.optional(),
  id: label.optional(),
  tier: z.enum(['S', 'A', 'B']).optional(),
  isHighlight: z.boolean().optional(),
  frames: z.int().positive().optional(),
  startFrame: nonneg.optional(),
  endFrame: z.int().positive().optional(),
  durationSec: posNum.optional(),
  poseCount: z.int().positive().optional(),
  poseFiles: z.array(label).optional(),
  poseSha256s: z.array(z.string().regex(/^[a-f0-9]{64}$/i)).optional(),
  characterLayers: z.array(label).optional(),
  microActing: z.array(z.enum(['blink', 'gaze', 'nod', 'breath', 'hair-cloth', 'lip-sync', 'hand-shift'])).optional(),
  vfxLayers: z.array(vfxLayerSchema).optional(),
  camera: cameraSchema.optional(),
  cameraCurve: z.enum(['uniform-smoothstep', 'punch-in', 'whip-pan', 'impact-shake', 'multi-key', 'hard-cut-combo', 'locked-hold']).optional(),
  hitStopFrames: nonneg.optional(),
  shakeFrames: nonneg.optional(),
  triggerFrame: nonneg.optional(),
  emptySceneHold: z.boolean().optional(),
  rationale: z.string().optional(),
}).passthrough();

const planEnvelopeSchema = z.object({
  episode: z.string().optional(),
  fps: posNum.default(24),
  shots: z.array(shotPlanSchema).optional(),
  scenes: z.array(shotPlanSchema).optional(),
}).passthrough();

export type MotionBudgetIssue = {
  scope: string;
  code:
    | 'missing-highlight-tier'
    | 'lazy-highlight'
    | 'lazy-action-shot'
    | 'ken-burns-monopoly'
    | 'ken-burns-streak'
    | 'monotonous-camera'
    | 'wax-figure-long-shot'
    | 'perfunctory-vfx';
  message: string;
};

export type MotionBudgetOptions = {
  maxPureKenBurnsRatio?: number;
  maxConsecutiveKenBurns?: number;
  maxWaxFigureSec?: number;
  minHighlightShots?: number;
  highlightShotIds?: Iterable<string>;
};

const impactKinds = new Set(['projectile', 'strike', 'beam', 'explosion', 'clash']);
const dynamicCurves = new Set(['punch-in', 'whip-pan', 'impact-shake', 'multi-key', 'hard-cut-combo']);

export function checkMotionBudget(rawPlan: unknown, options: MotionBudgetOptions = {}) {
  const plan = planEnvelopeSchema.parse(rawPlan);
  const rawShots = plan.shots ?? plan.scenes;
  if (!rawShots?.length) throw Error('视觉动效计划须包含非空的 shots 或 scenes 数组。');

  const fps = plan.fps;
  const maxPureKenBurnsRatio = options.maxPureKenBurnsRatio ?? 0.4;
  const maxConsecutiveKenBurns = options.maxConsecutiveKenBurns ?? 2;
  const maxWaxFigureSec = options.maxWaxFigureSec ?? 4.5;
  const externalHighlights = new Set(options.highlightShotIds ?? []);
  const minHighlightShots = options.minHighlightShots ?? (rawShots.length >= 8 ? 1 : 0);

  const issues: MotionBudgetIssue[] = [];
  let highlightCount = 0;
  let pureKenBurnsCount = 0;
  let consecutiveKenBurns = 0;
  let maxStreak = 0;
  let shallowSmoothstepCount = 0;

  const shotSummaries = rawShots.map((shot, index) => {
    const id = shot.shotId ?? shot.id;
    if (!id) throw Error(`第 ${index + 1} 项缺少 shotId 或 id。`);
    const frames = shot.frames ?? (shot.endFrame !== undefined && shot.startFrame !== undefined ? shot.endFrame - shot.startFrame : undefined);
    const durationSec = shot.durationSec ?? (frames !== undefined ? frames / fps : 0);

    const inferredHighlight = Boolean(
      shot.isHighlight ||
      externalHighlights.has(id) ||
      (shot.rationale && /角色高光|高光/.test(shot.rationale)),
    );
    const tier: 'S' | 'A' | 'B' = shot.tier ?? (inferredHighlight ? 'S' : 'B');
    if (tier === 'S') highlightCount++;

    const poseCount = shot.poseCount ?? (shot.poseFiles?.length ?? 1);
    if (shot.poseFiles && new Set(shot.poseFiles).size < Math.max(2, poseCount)) {
      issues.push({
        scope: `shot:${id}`,
        code: 'perfunctory-vfx',
        message: `第 ${id} 镜声明了多姿动作（poseCount=${poseCount}），但 poseFiles 存在重复或不足（去重后仅 ${new Set(shot.poseFiles).size} 幅）。`,
      });
    }
    if (shot.poseSha256s && new Set(shot.poseSha256s.map(h => h.toLowerCase())).size < Math.max(2, poseCount)) {
      issues.push({
        scope: `shot:${id}`,
        code: 'perfunctory-vfx',
        message: `第 ${id} 镜声明了多姿动作（poseCount=${poseCount}），但 poseSha256s 存在相同图片的重复哈希。`,
      });
    }
    const characterLayers = shot.characterLayers ?? [];
    const microActing = shot.microActing ?? [];
    const vfxLayers = shot.vfxLayers ?? [];
    const cam = shot.camera;
    const curve = shot.cameraCurve ?? cam?.curve ?? (Array.isArray(cam?.keys) && cam.keys.length >= 3 ? 'multi-key' : 'uniform-smoothstep');
    const hitStopFrames = shot.hitStopFrames ?? cam?.hitStopFrames ?? 0;
    const shakeFrames = shot.shakeFrames ?? cam?.shakeFrames ?? 0;
    const startZoom = cam?.startZoom ?? 1;
    const endZoom = cam?.endZoom ?? 1;
    const zoomDelta = Math.abs(endZoom - startZoom);
    const easing = cam?.easing ?? 'smoothstep';

    const hasBodyAction = poseCount >= 2 || characterLayers.length > 0;
    const hasMicroActing = microActing.length > 0;
    const hasVfx = vfxLayers.length > 0;
    const hasImpactCamera = dynamicCurves.has(curve) || hitStopFrames >= 1 || shakeFrames >= 2 || zoomDelta >= 0.14;
    const pureKenBurns = !hasBodyAction && !hasMicroActing && !hasVfx;

    const isIntroCard = index === 0 && durationSec > 0 && durationSec <= 4;
    if (pureKenBurns) {
      pureKenBurnsCount++;
      if (!isIntroCard) {
        consecutiveKenBurns++;
        maxStreak = Math.max(maxStreak, consecutiveKenBurns);
        if (consecutiveKenBurns === maxConsecutiveKenBurns + 1) {
          issues.push({
            scope: `shot:${id}`,
            code: 'ken-burns-streak',
            message: `截至第 ${id} 镜已连续 ${consecutiveKenBurns} 镜仅做单图基础推拉（上限 ${maxConsecutiveKenBurns} 镜），请补画换姿、眨眼视线微表演或局部动效。`,
          });
        }
      }
    } else {
      consecutiveKenBurns = 0;
    }

    if (easing === 'smoothstep' && curve === 'uniform-smoothstep' && zoomDelta <= 0.09) {
      shallowSmoothstepCount++;
    }

    if (tier === 'S') {
      const missing: string[] = [];
      if (!hasBodyAction) missing.push('多姿补画或人物关节/肢体分层动作（poseCount >= 2 或 characterLayers）');
      if (!hasImpactCamera) missing.push('变速冲击运镜、顿帧或短震衰减（punch-in/multi-key/hitStopFrames/shakeFrames）');
      if (!hasVfx) missing.push('分层物理动效或受光碎屑反馈（vfxLayers）');
      if (missing.length) {
        issues.push({
          scope: `shot:${id}`,
          code: 'lazy-highlight',
          message: `第 ${id} 镜为 S 级高光镜，禁止用单图慢推敷衍，当前缺少：${missing.join('、')}。`,
        });
      }
    } else if (tier === 'A') {
      if (!hasBodyAction && !hasVfx && !dynamicCurves.has(curve)) {
        issues.push({
          scope: `shot:${id}`,
          code: 'lazy-action-shot',
          message: `第 ${id} 镜为 A 级动作/转折镜，须有补画换姿、分层动作、局部特效或对准触发词的变速运镜，不能只做单图匀速平移缩放。`,
        });
      }
    }

    if (durationSec > maxWaxFigureSec && !shot.emptySceneHold && !hasBodyAction && !hasMicroActing) {
      issues.push({
        scope: `shot:${id}`,
        code: 'wax-figure-long-shot',
        message: `第 ${id} 镜持续 ${durationSec.toFixed(2)} 秒（超过 ${maxWaxFigureSec} 秒），人物既无换姿分层也无眨眼、转眼或发丝衣摆随动（空景镜头请显式标 emptySceneHold: true）。`,
      });
    } else if (durationSec > 8 && !shot.emptySceneHold) {
      const beatCount = (poseCount - 1) + characterLayers.length + microActing.length + vfxLayers.length;
      if (beatCount < 2) {
        issues.push({
          scope: `shot:${id}`,
          code: 'wax-figure-long-shot',
          message: `第 ${id} 镜长达 ${durationSec.toFixed(2)} 秒，仅有 ${beatCount} 项局部变化，超过 8 秒的人物镜头至少需要 2 拍可见动作、子镜切换或反应变化。`,
        });
      }
    }

    for (const [vIndex, vfx] of vfxLayers.entries()) {
      const vScope = `shot:${id}:vfx[${vIndex}]`;
      if (vfx.behavior && /fade-before-contact|提前淡出|未触先散|static-ring|静态贴图/.test(vfx.behavior)) {
        issues.push({
          scope: vScope,
          code: 'perfunctory-vfx',
          message: `第 ${id} 镜特效（${vfx.kind}）使用了敷衍做法「${vfx.behavior}」，须画出接触帧命中反馈与余波。`,
        });
      }
      if (impactKinds.has(vfx.kind)) {
        if (vfx.contactFrame === undefined || !vfx.aftermath) {
          issues.push({
            scope: vScope,
            code: 'perfunctory-vfx',
            message: `第 ${id} 镜冲击类特效（${vfx.kind}）须同时标明接触帧 contactFrame 与命中余波 aftermath（如碎屑、气浪、受光或回弹），禁止碰前淡出。`,
          });
        }
        if ((vfx.kind === 'strike' || vfx.kind === 'clash') && !hasBodyAction) {
          issues.push({
            scope: vScope,
            code: 'perfunctory-vfx',
            message: `第 ${id} 镜为武器挥击/交锋（${vfx.kind}），禁止人物手臂静止只闪特效，须配补画姿势或手臂武器同动分层。`,
          });
        }
      }
    }

    return { id, tier, durationSec, pureKenBurns, zoomDelta, curve };
  });

  if (highlightCount < minHighlightShots) {
    issues.push({
      scope: 'episode',
      code: 'missing-highlight-tier',
      message: `全片共 ${rawShots.length} 镜，未声明足够的 S 级高光镜（当前 ${highlightCount} 镜，至少需 ${minHighlightShots} 镜）。`,
    });
  }

  const pureKenBurnsRatio = pureKenBurnsCount / rawShots.length;
  if (rawShots.length >= 4 && pureKenBurnsRatio > maxPureKenBurnsRatio) {
    issues.push({
      scope: 'episode',
      code: 'ken-burns-monopoly',
      message: `全片纯单图基础推拉镜头占比过高（${pureKenBurnsCount}/${rawShots.length} = ${(pureKenBurnsRatio * 100).toFixed(1)}%，上限 ${(maxPureKenBurnsRatio * 100).toFixed(0)}%），请按 S/A/B 分级补足分层动作、微表演与特效。`,
    });
  }

  const shallowRatio = shallowSmoothstepCount / rawShots.length;
  if (rawShots.length >= 5 && shallowRatio >= 0.55) {
    issues.push({
      scope: 'episode',
      code: 'monotonous-camera',
      message: `全片 ${(shallowRatio * 100).toFixed(1)}% 的镜头（${shallowSmoothstepCount}/${rawShots.length}）使用 ≤9% 幅度的同质化 smoothstep 慢推，缺乏固定锁镜、急推、快切与景别反差。`,
    });
  }

  return {
    passed: issues.length === 0,
    totalShots: rawShots.length,
    highlightShots: highlightCount,
    pureKenBurnsShots: pureKenBurnsCount,
    pureKenBurnsRatio: Number(pureKenBurnsRatio.toFixed(4)),
    maxConsecutiveKenBurns: maxStreak,
    shallowSmoothstepRatio: Number(shallowRatio.toFixed(4)),
    shots: shotSummaries,
    issues,
  };
}

export function extractStoryboardHighlightIds(storyboard: unknown): string[] {
  if (!storyboard || typeof storyboard !== 'object') return [];
  const board = storyboard as Record<string, any>;
  const declared = Array.isArray(board.visualDesign?.highlights) ? board.visualDesign.highlights : [];
  return declared
    .map((item: Record<string, unknown>) => (typeof item?.climaxShotId === 'string' ? item.climaxShotId.trim() : ''))
    .filter(Boolean);
}

const usage = `用法：npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-motion-budget.ts 视觉动效计划.json [--storyboard 分镜.json] [--max-ken-burns 0.4]
按 S/A/B 三级镜头预算审查成片视觉方案，拦截「全片单图 1.05x 慢推 PPT」「高光镜无分层动作与变速冲击」「超 4.5 秒人物蜡像静止」「投射物未触先淡出、武器碎裂手不动」等偷懒做法。
未通过时退出码为 2；输入错误退出码为 1。`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { positionals, values } = parseArgs({
      allowPositionals: true,
      options: {
        storyboard: { type: 'string' },
        'max-ken-burns': { type: 'string' },
        help: { type: 'boolean' },
      },
    });
    if (values.help || positionals.length !== 1) {
      console.log(usage);
      if (!values.help) process.exitCode = 1;
    } else {
      const plan = JSON.parse(await readFile(path.resolve(positionals[0]!), 'utf8'));
      const highlightShotIds = values.storyboard
        ? extractStoryboardHighlightIds(JSON.parse(await readFile(path.resolve(values.storyboard), 'utf8')))
        : undefined;
      const maxPureKenBurnsRatio = values['max-ken-burns'] === undefined ? undefined : Number(values['max-ken-burns']);
      if (maxPureKenBurnsRatio !== undefined && (!Number.isFinite(maxPureKenBurnsRatio) || maxPureKenBurnsRatio < 0 || maxPureKenBurnsRatio > 1)) {
        throw Error('--max-ken-burns 须为 0 到 1 之间的数字。');
      }
      const report = checkMotionBudget(plan, { highlightShotIds, maxPureKenBurnsRatio });
      console.log(JSON.stringify(report, null, 2));
      if (!report.passed) process.exitCode = 2;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
