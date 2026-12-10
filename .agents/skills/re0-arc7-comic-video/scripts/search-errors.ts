import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultCatalog = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../docs/productions/chapter070/error-catalog.md',
);

const sectionAliases: Record<string, string> = {
  storyboard: '分镜与生图',
  plan: '分镜与生图',
  voice: '配音、对齐与混音',
  alignment: '配音、对齐与混音',
  sound: '配音、对齐与混音',
  visuals: '运镜、动效与成片',
  render: '运镜、动效与成片',
  review: '运镜、动效与成片',
  covers: '封面、打包与交付',
  package: '封面、打包与交付',
  delivery: '封面、打包与交付',
};

export type ErrorEntry = {
  section: string;
  problem: string;
  diagnosis: string;
  remediation: string;
};

export type SearchOptions = {
  catalogFile?: string;
  section?: string;
  queries?: string[];
  full?: boolean;
  limit?: number;
};

export function parseErrorCatalog(markdown: string): ErrorEntry[] {
  const entries: ErrorEntry[] = [];
  let currentSection = '';
  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('## ')) {
      currentSection = line.slice(3).trim();
      continue;
    }
    if (!currentSection || !line.startsWith('|') || line.startsWith('| ---')) continue;
    const cells = line.split('|').slice(1, -1).map(cell => cell.trim());
    if (cells.length < 3 || cells[0] === '遇到的问题' || cells[0] === '制作阶段') continue;
    entries.push({
      section: currentSection,
      problem: cells[0]!,
      diagnosis: cells[1]!,
      remediation: cells.slice(2).join(' | '),
    });
  }
  return entries;
}

function summarizeRemediation(text: string, maxChars = 220): string {
  const linkMatches = text.match(/\[[^\]]+\]\([^)]+\)/g) ?? [];
  const plain = text.replace(/\s+/g, ' ').trim();
  if (plain.length <= maxChars) return plain;
  const cut = plain.slice(0, maxChars);
  const sentenceEnd = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('；'));
  const head = (sentenceEnd >= 60 ? cut.slice(0, sentenceEnd + 1) : cut + '…').trim();
  return `${head}（共引用 ${linkMatches.length} 处复盘记录，传 --full 查看完整历史案例）`;
}

export async function searchErrorCatalog(options: SearchOptions = {}) {
  const file = options.catalogFile ? path.resolve(options.catalogFile) : defaultCatalog;
  const entries = parseErrorCatalog(await readFile(file, 'utf8'));
  const targetSection = options.section
    ? (sectionAliases[options.section] ?? options.section)
    : undefined;
  if (options.section && !entries.some(e => e.section === targetSection)) {
    const valid = [...Object.keys(sectionAliases), ...new Set(entries.map(e => e.section))];
    throw new Error(`未知错题分类 "${options.section}"。可选值：${valid.join(', ')}`);
  }

  const queries = (options.queries ?? []).map(q => q.trim().toLowerCase()).filter(Boolean);
  const scored = entries
    .filter(entry => !targetSection || entry.section === targetSection)
    .map(entry => {
      if (!queries.length) return { entry, score: 1 };
      let score = 0;
      const p = entry.problem.toLowerCase();
      const d = entry.diagnosis.toLowerCase();
      const r = entry.remediation.toLowerCase();
      for (const q of queries) {
        if (p.includes(q)) score += 5;
        if (d.includes(q)) score += 3;
        if (r.includes(q)) score += 1;
      }
      return { entry, score };
    })
    .filter(item => item.score > 0);

  if (queries.length) scored.sort((a, b) => b.score - a.score);
  const limit = options.limit ?? (queries.length ? 8 : 20);
  const selected = scored.slice(0, Math.max(1, limit)).map(item => item.entry);

  const lines: string[] = [
    `# 错题集检索（匹配 ${scored.length} 条，显示 ${selected.length} 条）`,
  ];
  for (const item of selected) {
    const fix = options.full ? item.remediation : summarizeRemediation(item.remediation);
    lines.push(
      `\n## [${item.section}] ${item.problem}`,
      `- **定位**：${item.diagnosis}`,
      `- **改法与案例**：${fix}`,
    );
  }
  const text = lines.join('\n');
  return {
    totalMatched: scored.length,
    shown: selected.length,
    bytes: Buffer.byteLength(text, 'utf8'),
    entries: selected,
    text,
  };
}

const usage = `用法：
  npx tsx .agents/skills/re0-arc7-comic-video/scripts/search-errors.ts [--section STAGE_OR_HEADING] [--query KEYWORD]... [--limit N] [--full] [--stats]

按阶段或现象检索 docs/productions/chapter070/error-catalog.md，默认只输出定位方法与首段改法摘要，避免一次性载入 89 KB 全文。
--section 支持阶段别名：storyboard, plan, voice, alignment, sound, visuals, render, review, covers, package, delivery。`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.log(usage);
  } else {
    let section: string | undefined;
    const queries: string[] = [];
    let full = false;
    let stats = false;
    let limit: number | undefined;
    let error = '';
    while (args.length) {
      const a = args.shift()!;
      if (a === '--section' && args[0] && !args[0].startsWith('--')) section = args.shift()!;
      else if ((a === '--query' || a === '-q') && args[0] && !args[0].startsWith('--')) queries.push(args.shift()!);
      else if (a === '--limit' && args[0] && /^\d+$/.test(args[0])) limit = Number(args.shift()!);
      else if (a === '--full') full = true;
      else if (a === '--stats') stats = true;
      else if (!a.startsWith('--')) queries.push(a);
      else { error = `未知参数：${a}`; break; }
    }
    if (error) {
      console.error(`${error}\n${usage}`);
      process.exitCode = 1;
    } else {
      searchErrorCatalog({ section, queries, full, limit }).then(result => {
        if (stats) {
          console.log(JSON.stringify({ totalMatched: result.totalMatched, shown: result.shown, bytes: result.bytes }, null, 2));
        } else {
          console.log(result.text);
        }
      }).catch(err => {
        console.error(err instanceof Error ? err.message : String(err));
        process.exitCode = 1;
      });
    }
  }
}
