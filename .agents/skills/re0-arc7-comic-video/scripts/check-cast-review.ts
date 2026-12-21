import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { storyboardFrames } from './check-storyboard-sources.js';

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const review = z.object({
  referenceSha256: digest,
  frames: z.array(z.object({
    id: z.string().min(1), sha256: digest,
    status: z.enum(['pending', 'visible', 'partial', 'absent', 'revise']),
  })),
});

// Index the files actually displayed, including panels whose narration never names the character.
export async function castInventory(storyboard: string, reference: string) {
  const board = JSON.parse(await readFile(storyboard, 'utf8'));
  const hashes = new Map<string, string>();
  async function hash(file: string) {
    const cached = hashes.get(file);
    if (cached) return cached;
    const bytes = await readFile(file);
    if (!bytes.length) throw Error('文件为空 ' + file);
    const value = createHash('sha256').update(bytes).digest('hex');
    hashes.set(file, value);
    return value;
  }
  const referenceSha256 = await hash(path.resolve(reference));
  const frames = [];
  for (const { id, art, artSha256 } of storyboardFrames(board)) {
    if (typeof art !== 'string' || !art.trim()) throw Error('第 ' + id + ' 镜缺画稿路径。');
    const sha256 = await hash(path.resolve(path.dirname(storyboard), art));
    if (artSha256 != null && artSha256 !== sha256) throw Error('第 ' + id + ' 镜画稿与分镜哈希不符。');
    frames.push({ id: String(id), art, sha256, status: 'pending' });
  }
  return { reference, referenceSha256, frames };
}

export function checkCastReview(current: Awaited<ReturnType<typeof castInventory>>, input: unknown) {
  const prior = review.parse(input);
  const records = new Map(prior.frames.map(frame => [frame.id, frame]));
  if (records.size !== prior.frames.length) throw Error('出场核对表中有重复镜号。');
  const referenceChanged = prior.referenceSha256 !== current.referenceSha256;
  type State = typeof prior.frames[number]['status'] | 'missing' | 'changed';
  const groups: Record<State, string[]> = {
    visible: [], partial: [], absent: [], revise: [], pending: [], missing: [], changed: [],
  };
  for (const { id, sha256 } of current.frames) {
    const entry = records.get(id);
    records.delete(id);
    if (!entry) groups.missing.push(id);
    else if (entry.sha256 !== sha256 || referenceChanged) groups.changed.push(id);
    else groups[entry.status].push(id);
  }
  const removed = [...records.keys()];
  const complete = ![groups.missing, groups.pending, groups.revise, groups.changed, removed].some(list => list.length);
  return {
    complete, total: current.frames.length, referenceChanged, ...groups, removed,
    scope: '只核镜号、图稿与设定图的哈希和人工标记。出场判断、造型及动作须看图复核。',
  };
}

const usage = '用法 npx tsx check-cast-review.ts 采用分镜.json 设定图 [已核对.json]\n不传核对表时，按画面顺序列出分镜实际用图。逐幅看图将 pending 改为 visible、partial、absent 或 revise。画错造型记 revise。传入核对表后，未完成返回 2，输入错误返回 1。';
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--help') console.log(usage);
  else try {
    if (args.length < 2 || args.length > 3 || args.some(item => !item.trim())) throw Error(usage);
    const inventory = await castInventory(args[0], args[1]);
    if (args.length === 2) console.log(JSON.stringify(inventory, null, 2));
    else {
      const report = checkCastReview(inventory, JSON.parse(await readFile(args[2], 'utf8')));
      console.log(JSON.stringify(report, null, 2));
      if (!report.complete) process.exitCode = 2;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
