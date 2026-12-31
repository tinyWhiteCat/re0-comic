import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { lintDialogueStyle, spokenFrames, storyboardFrames } from './check-storyboard-sources.js';

type Selection = { shot?: string; from?: string; to?: string };

function selectSpoken(board: Record<string, unknown>, { shot, from, to }: Selection = {}) {
  if (shot !== undefined && (from !== undefined || to !== undefined)) {
    throw Error('--shot 不能与 --from 或 --to 同用。');
  }
  const frames = storyboardFrames(board);
  for (const frame of frames) {
    if (frame.narration != null && typeof frame.narration !== 'string') {
      throw Error(`第 ${frame.id} 镜口播须为文本。`);
    }
  }
  const spoken = spokenFrames(frames);
  if (!spoken.length) throw Error('未找到口播。请核对 narration 或旧稿的 page.voice。');
  function indexOf(id: string) {
    const index = spoken.findIndex(frame => frame.id === id);
    if (index < 0) throw Error(`找不到有口播的镜号「${id}」。`);
    return index;
  }
  let start = from === undefined ? 0 : indexOf(from);
  let end = to === undefined ? spoken.length - 1 : indexOf(to);
  if (start > end) throw Error('起始镜号在结束镜号之后，请核对播放顺序。');
  if (shot !== undefined) {
    const index = indexOf(shot);
    start = Math.max(0, index - 1);
    end = index + 1;
  }
  return spoken.slice(start, end + 1);
}

// A first reading should not reveal the intended meaning through stage directions or source notes.
export function readNarration(board: Record<string, unknown>, selection: Selection = {}): string {
  return selectSpoken(board, selection).map(frame => frame.narration.trim()).join('\n');
}

export function lintNarration(board: Record<string, unknown>, selection: Selection = {}) {
  const selected = selectSpoken(board, selection);
  const hints = lintDialogueStyle(selected);
  return {
    passed: hints.length === 0,
    checkedSpokenShots: selected.length,
    issues: hints,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: {
      shot: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' },
      lint: { type: 'boolean' }, help: { type: 'boolean' },
    } });
    if (values.help || positionals.length !== 1) {
      console.log(`用法：read-narration.ts 分镜.json [--shot 镜号 | --from 起始镜号 --to 结束镜号] [--lint]
按画面顺序只输出中文口播，跳过无词镜。--shot 只读指定镜及前后各一段有声口播。
用 --from 和 --to 可读到追问处就停，包含两端有口播的镜号。省略一端则读至相应的开头或结尾。
加 --lint 输出生硬句式筛查 JSON（电报式四连句号、翻译腔套词、看图报站位、长段无角色原话），命中时退出码为 2。
试读不合成语音，不改稿。原著校对另用 check-storyboard-sources.ts。`);
      if (!values.help) process.exitCode = 1;
    } else {
      const board = JSON.parse(await readFile(positionals[0], 'utf8'));
      if (values.lint) {
        const report = lintNarration(board, values);
        console.log(JSON.stringify(report, null, 2));
        if (!report.passed) process.exitCode = 2;
      } else {
        console.log(readNarration(board, values));
      }
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
