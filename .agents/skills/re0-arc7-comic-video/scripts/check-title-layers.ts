import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PNG } from 'pngjs';

const archive = fileURLToPath(new URL('../../../../data/productions/chapter070/section02/video-v4-bingtang/overlays/outro-re0.png', import.meta.url));
const originalHash = '873e0075319fde20f4b226fdacbf79603f851cec630f9089b3e5a013811b0aa1';
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
type Image = Pick<PNG, 'width' | 'height' | 'data'>;
type Placement = { expectedMargin: number; offsetX?: number; offsetY?: number };

function visible({ data, width, height }: Image) {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0, i = 3; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (data[i] < 28) continue;
      left = Math.min(left, x); top = Math.min(top, y);
      right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
  }
  if (right < left) throw Error('片尾图层没有可见笔画。');
  return { left, top, width: right - left + 1, height: bottom - top + 1,
    marginRight: width - right - 1, marginBottom: height - bottom - 1 };
}

// Compare ink coverage, ignoring transparent padding, position and uniform scaling.
const columns = 160, rows = 56;
function coverage(image: Image) {
  const bounds = visible(image);
  const bins = new Float64Array(columns * rows);
  const { left, top, width, height } = bounds;
  // Weight partial pixels at bin boundaries so rounding does not change small text.
  const dx = width / columns, dy = height / rows;
  for (let row = 0; row < rows; row++) {
    const y0 = row * dy, y1 = Math.min(height, (row + 1) * dy);
    for (let col = 0; col < columns; col++) {
      const x0 = col * dx, x1 = Math.min(width, (col + 1) * dx);
      let sum = 0;
      for (let y = Math.floor(y0); y < y1; y++) {
        const overlap = Math.min(y1, y + 1) - Math.max(y0, y);
        for (let x = Math.floor(x0); x < x1; x++) {
          const alpha = image.data[((top + y) * image.width + left + x) * 4 + 3];
          sum += alpha * overlap * (Math.min(x1, x + 1) - Math.max(x0, x));
        }
      }
      bins[row * columns + col] = sum / (dx * dy);
    }
  }
  return { bounds, bins };
}

// Only opt in for a full-frame transparent layer. The last overlay may translate it again.
function position(bounds: ReturnType<typeof visible>, { expectedMargin, offsetX = 0, offsetY = 0 }: Placement) {
  if (!Number.isSafeInteger(expectedMargin) || expectedMargin < 0) throw Error('--expected-margin 须为非负整数。');
  if (![offsetX, offsetY].every(Number.isSafeInteger)) throw Error('片尾偏移量须为整数像素。');
  return { expectedMargin, offsetX, offsetY, bounds: {
    ...bounds, left: bounds.left + offsetX, top: bounds.top + offsetY,
    marginRight: bounds.marginRight - offsetX, marginBottom: bounds.marginBottom - offsetY,
  } };
}

export function compareOutro(reference: Image, layer: Image, options?: Placement) {
  const ref = coverage(reference), placed = coverage(layer);
  const a = ref.bounds, b = placed.bounds;
  const ratioChange = Math.abs((b.width * a.height) / (b.height * a.width) - 1);
  let ink = 0, diff = 0, latinInk = 0, latinDiff = 0;
  for (let i = 0; i < ref.bins.length; i++) {
    const weight = Math.max(ref.bins[i], placed.bins[i]);
    const delta = Math.abs(ref.bins[i] - placed.bins[i]);
    ink += weight; diff += delta;
    // The small English line contributes too little to the whole image to catch its removal.
    const x = ((i % columns) + 0.5) / columns, y = (Math.floor(i / columns) + 0.5) / rows;
    if (x >= 0.28 && x <= 0.72 && y >= 0.85 && y <= 0.96) {
      latinInk += weight; latinDiff += delta;
    }
  }
  const difference = diff / ink;
  const latinDifference = latinInk ? latinDiff / latinInk : 1;
  const warnings: string[] = [];
  if (ratioChange > 0.04) warnings.push('可见字标宽高比变化，请查裁边与非等比缩放。');
  if (difference > 0.3) warnings.push('片尾轮廓与系列原图差异较大，请查是否误换字标。');
  if (latinDifference > 0.45) warnings.push('请单独核对英文小字是否完整。');
  const placement = options && position(b, options);
  if (placement) {
    const { expectedMargin, bounds: { left, top, marginRight, marginBottom } } = placement;
    if (Math.min(left, top, marginRight, marginBottom) < 0) warnings.push('合成后片尾字标超出画幅，可见笔画会被裁切。');
    if (marginRight !== expectedMargin || marginBottom !== expectedMargin) {
      warnings.push(`片尾字标距右边 ${marginRight} 像素，距底边 ${marginBottom} 像素，预期均为 ${expectedMargin} 像素。`);
    }
  }
  return { bounds: b, ratioChange, difference, latinDifference, warnings, ...(placement && { placement }) };
}

export async function checkTitleLayers(directory: string, original = archive, options?: Placement) {
  const load = (file: string) => readFile(path.join(directory, file));
  const [source, intro, outro, record, manifest] = await Promise.all([
    readFile(original), load('titles/intro.png'), load('titles/outro.png'),
    load('titles/title-assets.json'), load('visual/manifest.json'),
  ]);
  const titles = JSON.parse(record.toString('utf8')), visual = JSON.parse(manifest.toString('utf8'));
  const hashes = { intro: sha(intro), outro: sha(outro) };
  for (const key of ['intro', 'outro'] as const) {
    if (titles?.[key]?.sha256 !== hashes[key] || visual?.[key] !== hashes[key]) {
      throw Error(`实际 ${key}.png 与题字或渲染清单不一致。`);
    }
  }
  const sources = titles.sources ?? {};
  for (const key of ['outro', 'mark']) {
    if (key in sources && sources[key]?.sha256 !== originalHash) {
      throw Error(`题字清单中的 sources.${key} 与系列片尾原图不一致。`);
    }
  }
  if ('outroPlaced' in sources && sources.outroPlaced?.sha256 !== hashes.outro) {
    throw Error('本期声明复用的片尾图层已变化，请核对版本。');
  }
  if (sha(source) !== originalHash) throw Error('片尾源文件与系列原图哈希不符，请核对采用版本。');
  const result = compareOutro(PNG.sync.read(source), PNG.sync.read(outro), options);
  if (!('outro' in sources || 'mark' in sources)) result.warnings.push('题字清单未注明片尾原图，请复核来源。');
  return { original: originalHash, ...hashes, ...result,
    manualReview: '对照归档片头检查当期节名字形，实看片尾中英文、颜色、留边及淡入。' };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: {
      help: { type: 'boolean' }, 'expected-margin': { type: 'string' },
      'offset-x': { type: 'string' }, 'offset-y': { type: 'string' },
    } });
    if (values.help || positionals.length < 1 || positionals.length > 2) {
      console.log(`用法：check-title-layers.ts 成片制作目录 [系列片尾透明原图.png] [--expected-margin N [--offset-x X] [--offset-y Y]]
仅对与成片同尺寸的透明图层指定 --expected-margin，检查完全显影时右侧、底部留边是否均为 N 像素。
偏移量按最终合成时的平移填写，默认均为 0，向右、向下为正，负数写作 --offset-x=-2。`);
      if (!values.help) process.exitCode = 1;
    } else {
      const { 'expected-margin': margin, 'offset-x': x, 'offset-y': y } = values;
      if (margin === undefined && (x !== undefined || y !== undefined)) throw Error('指定偏移量时须同时提供 --expected-margin。');
      const pixels = (s = '0') => /^-?\d+$/.test(s) ? Number(s) : NaN;
      const options = margin === undefined ? undefined : { expectedMargin: pixels(margin), offsetX: pixels(x), offsetY: pixels(y) };
      const report = await checkTitleLayers(positionals[0], positionals[1], options);
      console.log(JSON.stringify(report, null, 2));
      if (report.warnings.length) process.exitCode = 2;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
