import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';

const label = z.string().regex(/\S/);
const references = z.object({
  refs: z.unknown().optional(),
  referenceImages: z.unknown().optional(),
  referenced_image_paths: z.unknown().optional(),
});
const job = references.extend({
  candidate: z.union([label, z.number()]).optional(),
  request: z.unknown().optional(),
  input: z.unknown().optional(),
});
const paths = z.array(label);

// Saved jobs wrap the actual image request under request or input. Do not
// infer references from paths mentioned in the prompt or an output inventory.
function referenceFields(value: unknown) {
  const parsed = references.safeParse(value);
  if (!parsed.success) return [];
  const { refs, referenceImages, referenced_image_paths } = parsed.data;
  return [refs, referenceImages, referenced_image_paths].filter(item => item !== undefined);
}

export function checkImageReferences(
  input: unknown, required: string[], candidates: string[] = [], base = process.cwd(), forbidden: string[] = [],
) {
  const tasks = z.array(job).parse(Array.isArray(input) ? input : [input]);
  if (!tasks.length) throw Error('出图任务清单为空。');
  if (!required.length || !paths.safeParse(required).success) throw Error('请用 --require 指定要核对的参考图。');
  if (!paths.safeParse(forbidden).success) throw Error('--forbid 须指定本次排除的参考图。');
  if (!label.safeParse(base).success) throw Error('--base 目录不能为空。');
  const ids = new Set<string>();
  for (const { candidate } of tasks) {
    if (candidate === undefined) continue;
    if (ids.has(String(candidate))) throw Error('候选编号重复，无法区分 ' + candidate);
    ids.add(String(candidate));
  }
  const selected = new Set(candidates);
  for (const id of selected) if (!ids.has(id)) throw Error('找不到候选 ' + id);

  const hashes = new Map<string, string>();
  function hash(file: string) {
    const cached = hashes.get(file);
    if (cached) return cached;
    const data = readFileSync(file);
    if (!data.length) throw Error('参考图是空文件 ' + file);
    const digest = createHash('sha256').update(data).digest('hex');
    hashes.set(file, digest);
    return digest;
  }
  const identify = (file: string) => ({ file, sha256: hash(path.resolve(file)) });
  const expected = required.map(identify);
  const excluded = forbidden.map(identify);
  const blocked = new Set(excluded.map(item => item.sha256));
  const conflict = expected.find(item => blocked.has(item.sha256));
  if (conflict) throw Error('--require 和 --forbid 指向内容相同的参考图 ' + conflict.file);
  const checks = tasks.flatMap((task, index) => {
    const { candidate } = task;
    if (selected.size && (candidate === undefined || !selected.has(String(candidate)))) return [];
    const sources = [task, task.request, task.input].flatMap(referenceFields);
    const files = paths.safeParse(sources[0]);
    if (sources.length !== 1 || !files.success) {
      throw Error(`任务 ${index + 1} 须在顶层、request 或 input 中提供一组路径。refs、referenceImages、referenced_image_paths 只用其中一个字段。`);
    }
    const actual = files.data.map(file => ({ file, sha256: hash(path.resolve(base, file)) }));
    const present = new Set(actual.map(item => item.sha256));
    const missing = expected.filter(item => !present.has(item.sha256)).map(item => item.file);
    const conflicts = actual.filter(item => blocked.has(item.sha256)).map(item => item.file);
    return [{ task: index + 1, candidate, actual, missing, ...(blocked.size && { conflicts }) }];
  });
  return {
    passed: checks.every(check => !check.missing.length && !check.conflicts?.length),
    expected, ...(blocked.size && { excluded }), checks,
    scope: '只核对所选任务清单中的文件内容。接口是否收到图片、画面是否符合设定须另查。',
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: {
      require: { type: 'string', multiple: true }, forbid: { type: 'string', multiple: true },
      candidate: { type: 'string', multiple: true },
      base: { type: 'string' }, help: { type: 'boolean' },
    } });
    const usage = '用法 npx tsx check-image-references.ts 请求.json --require 设定图 [--forbid 旧图] [--candidate 编号] [--base 目录]';
    if (values.help) console.log(usage + '\n在顶层、request 或 input 中只传一组路径，字段为 refs、referenceImages 或 referenced_image_paths。\n--require 和 --forbid 可重复，路径相对当前目录。任务内路径相对 --base，默认当前目录。按内容查缺图 missing 和混入的旧图 conflicts。\n--candidate 可重复。不选编号时逐项检查全部任务。');
    else {
      if (positionals.length !== 1) throw Error(usage);
      const result = checkImageReferences(JSON.parse(readFileSync(positionals[0], 'utf8')), values.require ?? [], values.candidate, values.base, values.forbid);
      console.log(JSON.stringify(result, null, 2));
      if (!result.passed) process.exitCode = 2;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
