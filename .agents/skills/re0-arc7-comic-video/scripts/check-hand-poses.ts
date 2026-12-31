import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PNG } from 'pngjs';
import { z } from 'zod';

const label = z.string().trim().min(1);
const hash = z.string().regex(/^[a-f0-9]{64}$/i);
const nonneg = z.int().nonnegative();
const pos = z.int().positive();

export const screenDirections = [
  'right', 'down-right', 'down', 'down-left', 'left', 'up-left', 'up', 'up-right',
] as const;
export type ScreenDirection = (typeof screenDirections)[number];

const vectors: Record<ScreenDirection, readonly [number, number]> = {
  right: [1, 0],
  'down-right': [Math.SQRT1_2, Math.SQRT1_2],
  down: [0, 1],
  'down-left': [-Math.SQRT1_2, Math.SQRT1_2],
  left: [-1, 0],
  'up-left': [-Math.SQRT1_2, -Math.SQRT1_2],
  up: [0, -1],
  'up-right': [Math.SQRT1_2, -Math.SQRT1_2],
};

const oppositeDirection: Record<ScreenDirection, ScreenDirection> = {
  right: 'left',
  'down-right': 'up-left',
  down: 'up',
  'down-left': 'up-right',
  left: 'right',
  'up-left': 'down-right',
  up: 'down',
  'up-right': 'down-left',
};

function reflectDirectionAcross(dir: ScreenDirection, axis: ScreenDirection): ScreenDirection {
  const [ax, ay] = vectors[axis];
  const [tx, ty] = vectors[dir];
  const dot = tx * ax + ty * ay;
  const rx = 2 * dot * ax - tx;
  const ry = 2 * dot * ay - ty;
  let best: ScreenDirection = oppositeDirection[dir];
  let bestScore = -Infinity;
  for (const candidate of screenDirections) {
    const [cx, cy] = vectors[candidate];
    const score = rx * cx + ry * cy;
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

const directionSchema = z.enum(screenDirections);
const thumbDirectionSchema = z.enum([...screenDirections, 'toward-camera', 'away-from-camera']);
const gripSchema = z.strictObject({
  style: z.enum(['forward', 'reverse']),
  bladeDir: directionSchema,
  prop: label.optional(),
});
const handEntrySchema = z.strictObject({
  shotId: label,
  character: label,
  side: z.enum(['left', 'right']),
  multiArm: z.boolean().optional(),
  extensionDir: directionSchema,
  facingCamera: z.enum(['palm', 'back', 'edge']),
  thumbSide: thumbDirectionSchema,
  pose: z.enum(['open', 'fist', 'grip', 'chop', 'pinch', 'point', 'support']).default('open'),
  visibleFingers: z.int().min(0).max(5).optional(),
  occludedFingers: z.int().min(0).max(5).default(0),
  occlusionReason: label.optional(),
  grip: gripSchema.optional(),
  art: label.optional(),
  artSha256: hash.optional(),
  crop: z.tuple([nonneg, nonneg, pos, pos]).optional(),
  reviewed: z.boolean().default(false),
});
const handPlanSchema = z.union([
  z.array(handEntrySchema).nonempty(),
  z.strictObject({
    episode: label.optional(),
    hands: z.array(handEntrySchema).nonempty(),
  }),
]);

export type HandEntry = z.input<typeof handEntrySchema>;
export type HandIssue = {
  shotId: string;
  character: string;
  side: 'left' | 'right';
  code:
    | 'collinear-thumb'
    | 'backward-thumb'
    | 'depth-thumb-on-flat-hand'
    | 'reversed-chirality'
    | 'reversed-grip'
    | 'duplicate-same-side'
    | 'finger-count'
    | 'missing-occlusion-reason'
    | 'unreviewed'
    | 'crop-error';
  message: string;
};

const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const safeSlug = (value: string) => value.replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '') || 'item';

function slicePng(source: PNG, [left, top, width, height]: [number, number, number, number]): Buffer {
  const out = new PNG({ width, height });
  PNG.bitblt(source, out, left, top, width, height, 0, 0);
  return PNG.sync.write(out);
}

// Verify 2D screen projection parity of chiral 3D hands (screen +X right, +Y down, +Z away from camera).
export function verifyHandGeometry(raw: HandEntry): HandIssue[] {
  const entry = handEntrySchema.parse(raw);
  const { shotId, character, side, extensionDir, facingCamera, thumbSide, pose, visibleFingers, occludedFingers, occlusionReason, grip, reviewed } = entry;
  const issues: HandIssue[] = [];
  const sideText = side === 'left' ? '左手' : '右手';
  const [ax, ay] = vectors[extensionDir];
  const isDepthThumb = thumbSide === 'toward-camera' || thumbSide === 'away-from-camera';

  if (facingCamera !== 'edge') {
    if (isDepthThumb) {
      issues.push({
        shotId, character, side, code: 'depth-thumb-on-flat-hand',
        message: `第 ${shotId} 镜 ${character}${sideText}：掌面或手背朝向镜头时，拇指须填画面八方向之一；仅侧立手刀/正侧拳（facingCamera: "edge"）可填 ${thumbSide}。`,
      });
    } else {
      const [tx, ty] = vectors[thumbSide];
      const cross = ax * ty - ay * tx;
      const dot = ax * tx + ay * ty;
      if (Math.abs(cross) < 0.25) {
        issues.push({
          shotId, character, side, code: 'collinear-thumb',
          message: `第 ${shotId} 镜 ${character}${sideText}：掌面/手背正对镜头时，拇指侧（${thumbSide}）不能与手掌伸向（${extensionDir}）共线；若为侧立手刀或正侧握拳请改标 facingCamera: "edge"。`,
        });
      } else {
        if (dot < -0.5) {
          issues.push({
            shotId, character, side, code: 'backward-thumb',
            message: `第 ${shotId} 镜 ${character}${sideText}关节异常：手沿 ${extensionDir} 伸出时，拇指（${thumbSide}）不能逆向折回手腕/前臂后方。`,
          });
        }
        // Cross < 0 means thumb is counter-clockwise from extension on screen: valid for (left + palm) or (right + back).
        const expectedCrossSign = (side === 'left') === (facingCamera === 'palm') ? -1 : 1;
        if (Math.sign(cross) !== expectedCrossSign) {
          const faceText = facingCamera === 'palm' ? '掌心（指腹）' : '手背（指甲）';
          const oppositeSide = side === 'left' ? '右手' : '左手';
          const expectedThumb = reflectDirectionAcross(thumbSide, extensionDir);
          issues.push({
            shotId, character, side, code: 'reversed-chirality',
            message: `第 ${shotId} 镜 ${character}${sideText}画反：手沿 ${extensionDir} 伸出且${faceText}朝向镜头时，拇指侧应在 ${expectedThumb}，当前拇指在 ${thumbSide} 属于${oppositeSide}几何朝向。`,
          });
        }
      }
    }
  }

  if (grip && !isDepthThumb) {
    const [tx, ty] = vectors[thumbSide];
    const [bx, by] = vectors[grip.bladeDir];
    const dot = bx * tx + by * ty;
    if (grip.style === 'forward' && dot < -0.25) {
      issues.push({
        shotId, character, side, code: 'reversed-grip',
        message: `第 ${shotId} 镜 ${character}${sideText}正握方向冲突：正握时护手与刃尖（${grip.bladeDir}）须朝向虎口/拇指侧（${thumbSide}），当前刃向偏向小指侧（疑似画成反握或护手柄尾颠倒）。`,
      });
    } else if (grip.style === 'reverse' && dot > 0.25) {
      issues.push({
        shotId, character, side, code: 'reversed-grip',
        message: `第 ${shotId} 镜 ${character}${sideText}反握方向冲突：反握时护手与刃尖（${grip.bladeDir}）须朝向小指侧（${oppositeDirection[thumbSide]}），当前刃向偏向拇指侧（${thumbSide}）。`,
      });
    }
  }

  if (visibleFingers !== undefined) {
    if (visibleFingers + occludedFingers !== 5) {
      issues.push({
        shotId, character, side, code: 'finger-count',
        message: `第 ${shotId} 镜 ${character}${sideText}指节数异常：可见 ${visibleFingers} 指 + 遮挡 ${occludedFingers} 指 ≠ 5 指。`,
      });
    }
    if (occludedFingers > 0 && !occlusionReason) {
      issues.push({
        shotId, character, side, code: 'missing-occlusion-reason',
        message: `第 ${shotId} 镜 ${character}${sideText}有 ${occludedFingers} 指被遮挡，请在 occlusionReason 写明遮挡物（如剑柄、衣褶或掌缘）。`,
      });
    }
  } else if (pose === 'open') {
    issues.push({
      shotId, character, side, code: 'finger-count',
      message: `第 ${shotId} 镜 ${character}${sideText}为张手（open），请填写 visibleFingers（及必要的 occludedFingers）逐指数清拇指与四指。`,
    });
  }

  if (!reviewed) {
    issues.push({
      shotId, character, side, code: 'unreviewed',
      message: `第 ${shotId} 镜 ${character}${sideText}尚未标记 1:1 局部放大实看（reviewed: true）。`,
    });
  }

  return issues;
}

export async function checkHandPoses(
  input: unknown,
  options: { baseDir?: string; outDir?: string; requireCrops?: boolean } = {},
) {
  const parsed = handPlanSchema.parse(input);
  const list = Array.isArray(parsed) ? parsed : parsed.hands;
  const baseDir = options.baseDir ?? process.cwd();
  const issues: HandIssue[] = [];
  const crops: Array<{ shotId: string; character: string; side: 'left' | 'right'; crop: [number, number, number, number]; output?: string; cropSha256: string }> = [];
  const imageCache = new Map<string, { sha256: string; png: PNG }>();

  const seenPerShotSide = new Map<string, number>();
  for (const entry of list) {
    const key = `${entry.shotId}::${entry.character}::${entry.side}`;
    const count = (seenPerShotSide.get(key) ?? 0) + 1;
    seenPerShotSide.set(key, count);
    if (count === 2 && !entry.multiArm) {
      issues.push({
        shotId: entry.shotId, character: entry.character, side: entry.side, code: 'duplicate-same-side',
        message: `第 ${entry.shotId} 镜 ${entry.character}同幅登记了两只${entry.side === 'left' ? '左手' : '右手'}（多臂角色请显式设 multiArm: true）。`,
      });
    }
    issues.push(...verifyHandGeometry(entry));

    if (options.requireCrops && (!entry.art || !entry.crop)) {
      issues.push({
        shotId: entry.shotId, character: entry.character, side: entry.side, code: 'crop-error',
        message: `第 ${entry.shotId} 镜 ${entry.character}${entry.side === 'left' ? '左手' : '右手'}缺少原图路径 art 或 1:1 局部裁切框 crop。`,
      });
      continue;
    }

    if (entry.crop && !entry.art) {
      issues.push({
        shotId: entry.shotId, character: entry.character, side: entry.side, code: 'crop-error',
        message: `第 ${entry.shotId} 镜 ${entry.character}提供了 crop 但未提供原图路径 art。`,
      });
      continue;
    }

    if (entry.art && entry.crop) {
      const resolved = path.resolve(baseDir, entry.art);
      let cached = imageCache.get(resolved);
      if (!cached) {
        try {
          const bytes = await readFile(resolved);
          cached = { sha256: sha256(bytes), png: PNG.sync.read(bytes) };
          imageCache.set(resolved, cached);
        } catch (error) {
          issues.push({
            shotId: entry.shotId, character: entry.character, side: entry.side, code: 'crop-error',
            message: `第 ${entry.shotId} 镜无法读取原图 ${entry.art}：${error instanceof Error ? error.message : String(error)}`,
          });
          continue;
        }
      }
      if (entry.artSha256 && cached.sha256.toLowerCase() !== entry.artSha256.toLowerCase()) {
        issues.push({
          shotId: entry.shotId, character: entry.character, side: entry.side, code: 'crop-error',
          message: `第 ${entry.shotId} 镜原图 ${entry.art} 的 SHA-256 与记录不符。`,
        });
        continue;
      }
      const [x, y, w, h] = entry.crop;
      if (x + w > cached.png.width || y + h > cached.png.height) {
        issues.push({
          shotId: entry.shotId, character: entry.character, side: entry.side, code: 'crop-error',
          message: `第 ${entry.shotId} 镜裁切框 [${x},${y},${w},${h}] 超出原图尺寸 ${cached.png.width}x${cached.png.height}。`,
        });
        continue;
      }
      if (w < 32 || h < 32) {
        issues.push({
          shotId: entry.shotId, character: entry.character, side: entry.side, code: 'crop-error',
          message: `第 ${entry.shotId} 镜手部裁切框 ${w}x${h} 过小（须至少 32x32 原生像素），请扩大到含手腕与握点的局部区域。`,
        });
        continue;
      }
      const sliced = slicePng(cached.png, entry.crop);
      const cropSha256 = sha256(sliced);
      let output: string | undefined;
      if (options.outDir) {
        await mkdir(options.outDir, { recursive: true });
        const name = `${safeSlug(entry.shotId)}-${safeSlug(entry.character)}-${entry.side}-${count}.png`;
        output = path.join(options.outDir, name);
        await writeFile(output, sliced);
      }
      crops.push({ shotId: entry.shotId, character: entry.character, side: entry.side, crop: entry.crop, ...(output && { output }), cropSha256 });
    }
  }

  return {
    passed: issues.length === 0,
    checkedHands: list.length,
    cropsExtracted: crops.length,
    crops,
    issues,
    scope: '按二维投影手性定律核对「解剖左右手 × 伸向 × 掌背朝向 × 拇指方位」与正反握刃向，并可导出 1:1 局部裁切供肉眼复核指节、袖口与遮挡。',
  };
}

const usage = `用法：npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-hand-poses.ts 手部核验.json [--base 原图基准目录] [--out-dir 局部裁切输出目录] [--require-crops]
按角色自身左右（side: left|right）逐手核对：
  extensionDir：手腕往指根/拳峰在画面上的伸向（right|down-right|down|down-left|left|up-left|up|up-right）
  facingCamera：朝向镜头的一面（palm 掌心指腹 | back 手背指甲 | edge 侧立手刀或正侧拳）
  thumbSide：拇指/虎口在画面上的朝向（同上八方向）
  grip（可选）：{ style: "forward"|"reverse", bladeDir } 核对正握护手靠虎口侧、反握护手靠小指侧
  pose 为 open 时必填 visibleFingers（与 occludedFingers 之和须为 5），reviewed: true 表示已放大 1:1 实看。
发现左右手画反、正反握颠倒、同侧重复手、缺指或未实看时退出码为 2；输入错误退出码为 1。`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { positionals, values } = parseArgs({
      allowPositionals: true,
      options: {
        base: { type: 'string' },
        'out-dir': { type: 'string' },
        'require-crops': { type: 'boolean' },
        help: { type: 'boolean' },
      },
    });
    if (values.help || positionals.length !== 1) {
      console.log(usage);
      if (!values.help) process.exitCode = 1;
    } else {
      const file = path.resolve(positionals[0]!);
      const raw = JSON.parse(await readFile(file, 'utf8'));
      const report = await checkHandPoses(raw, {
        baseDir: values.base ? path.resolve(values.base) : path.dirname(file),
        outDir: values['out-dir'] ? path.resolve(values['out-dir']) : undefined,
        requireCrops: Boolean(values['require-crops']),
      });
      console.log(JSON.stringify(report, null, 2));
      if (!report.passed) process.exitCode = 2;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
