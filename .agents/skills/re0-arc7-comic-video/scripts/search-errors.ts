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

const linkPattern = /\[[^\]]+\]\([^)]+\)/g;

function matchingCase(text: string, queries: string[], maxChars: number): string | undefined {
  const hits = (s: string) => queries.filter(q => s.toLowerCase().includes(q));
  let best = { body: '', ref: '', score: 0 };
  // 连续几个案例有时共用一组文末链接，按节号配对，不能直接取最近的链接。
  for (const group of text.split(/(?<=\)) (?!·|\[)/)) {
    const links = group.match(linkPattern) ?? [];
    const cases = group.split(linkPattern, 1)[0]!.trim().split(/(?<=。) *(?=第\s*\d+\s*节)/);
    for (const body of cases) {
      const episode = body.match(/^第\s*(\d+)\s*节/)?.[1];
      const refs = links.filter(link => episode
        ? Number(link.match(/section(\d+)\//)?.[1]) === Number(episode)
        : cases.length === 1);
      const ref = refs.find(link => hits(link).length) ?? refs[0] ?? '';
      const score = hits(body + ' ' + ref).length;
      if (score > best.score) best = { body, ref, score };
    }
  }
  // 早期记录有些只留了链接，没有对应的案例正文。
  if (!best.score) return text.match(linkPattern)?.find(link => link.length <= maxChars && hits(link).length);
  const { body, ref } = best;
  if (body.length + ref.length + 1 <= maxChars) return (body + ' ' + ref).trim();
  const hit = hits(body)[0] ?? '';
  const keepLink = hit.length + ref.length + 3 <= maxChars ? ref : '';
  if (!hit && !keepLink) return undefined;
  const budget = maxChars - keepLink.length - 3; // 前后省略号和链接前的空格
  const at = body.toLowerCase().indexOf(hit);
  const before = Math.max(0, Math.floor((budget - hit.length) / 2));
  const start = Math.max(0, Math.min(at - before, body.length - budget));
  return ((start ? '…' : '') + body.slice(start, start + budget) +
    (start + budget < body.length ? '…' : '') + ' ' + keepLink).trim();
}

function summarizeRemediation(text: string, queries: string[], maxChars = 220): string {
  const linkMatches = text.match(linkPattern) ?? [];
  const plain = text.replace(/\s+/g, ' ').trim();
  if (plain.length <= maxChars) return plain;
  const match = queries.length > 0 && matchingCase(plain, queries, maxChars);
  if (match) return `${match}（传 --full 查看完整历史案例）`;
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
    const fix = options.full ? item.remediation : summarizeRemediation(item.remediation, queries);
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

按阶段或现象检索 docs/productions/chapter070/error-catalog.md，默认显示定位方法和匹配关键词的案例摘要。传 --full 查看完整改法。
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
