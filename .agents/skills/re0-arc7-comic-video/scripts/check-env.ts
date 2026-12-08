import { execFile } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

type FontCheck = {
  requested: string;
  matched: string | null;
  exactFamilyMatch: boolean;
};

export type EnvReport = {
  passed: boolean;
  node: { version: string; supported: boolean };
  nodeModulesInstalled: boolean;
  ffmpeg: { available: boolean; filters: Record<string, boolean>; encoders: Record<string, boolean> };
  ffprobe: { available: boolean };
  fonts: FontCheck[];
  optionalSkills: { videoShotcraftInstalled: boolean };
  warnings: string[];
  issues: string[];
};

function compareSemver(actual: string, minimum: [number, number, number]): boolean {
  const parts = actual.replace(/^v/, '').split('.').map(part => Number.parseInt(part, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const a = parts[i] ?? 0;
    const b = minimum[i]!;
    if (a > b) return true;
    if (a < b) return false;
  }
  return true;
}

async function exists(target: string): Promise<boolean> {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

async function matchFont(requested: string, expectedPattern: RegExp): Promise<FontCheck> {
  try {
    const { stdout } = await exec('fc-match', [requested]);
    const matched = stdout.trim() || null;
    return {
      requested,
      matched,
      exactFamilyMatch: Boolean(matched && expectedPattern.test(matched)),
    };
  } catch {
    return { requested, matched: null, exactFamilyMatch: false };
  }
}

export async function checkEnvironment(options: { strictFonts?: boolean; root?: string } = {}): Promise<EnvReport> {
  const root = options.root ? path.resolve(options.root) : repoRoot;
  const issues: string[] = [];
  const warnings: string[] = [];

  const nodeSupported = compareSemver(process.version, [22, 12, 0]);
  if (!nodeSupported) issues.push(`Node.js 版本 ${process.version} 低于要求的 >=22.12.0。`);

  const nodeModulesInstalled = await exists(path.join(root, 'node_modules'));
  if (!nodeModulesInstalled) {
    warnings.push('尚未安装 node_modules；运行测试、构建或 tsx 前请先执行 npm ci。');
  }

  let ffmpegAvailable = false;
  const filters: Record<string, boolean> = { ass: false, subtitles: false, perspective: false };
  const encoders: Record<string, boolean> = { libx264: false, aac: false };
  try {
    const [filterOut, encoderOut] = await Promise.all([
      exec('ffmpeg', ['-hide_banner', '-filters']),
      exec('ffmpeg', ['-hide_banner', '-encoders']),
    ]);
    ffmpegAvailable = true;
    for (const name of Object.keys(filters)) {
      filters[name] = new RegExp(`\\s${name}\\s`).test(filterOut.stdout);
      if (!filters[name]) issues.push(`FFmpeg 缺少必需滤镜：${name}。`);
    }
    for (const name of Object.keys(encoders)) {
      encoders[name] = new RegExp(`\\s${name}\\s`).test(encoderOut.stdout);
      if (!encoders[name]) issues.push(`FFmpeg 缺少必需编码器：${name}。`);
    }
  } catch {
    issues.push('未找到可用的 ffmpeg。');
  }

  let ffprobeAvailable = false;
  try {
    await exec('ffprobe', ['-version']);
    ffprobeAvailable = true;
  } catch {
    issues.push('未找到可用的 ffprobe。');
  }

  const fonts = await Promise.all([
    matchFont('Noto Sans CJK SC', /noto\s*sans\s*cjk/i),
    matchFont('DejaVu Sans', /dejavu\s*sans/i),
  ]);
  for (const font of fonts) {
    if (!font.exactFamilyMatch) {
      const msg = font.matched
        ? `字幕字体 "${font.requested}" 未安装，当前回退为 ${font.matched}，正式烧录字幕前须核对字形或安装目标字体。`
        : `无法通过 fc-match 检查字体 "${font.requested}"。`;
      if (options.strictFonts) issues.push(msg);
      else warnings.push(msg);
    }
  }

  const videoShotcraftInstalled = await exists(path.join(root, '.agents/skills/video-shotcraft/SKILL.md'));
  if (!videoShotcraftInstalled) {
    const hasInstaller = await readFile(path.join(root, 'scripts/install_skill.sh'), 'utf8').then(() => true).catch(() => false);
    warnings.push(
      hasInstaller
        ? '未安装可选镜头参考技能 video-shotcraft（需要时可在联网环境执行 bash scripts/install_skill.sh）。'
        : '未安装可选镜头参考技能 video-shotcraft。',
    );
  }

  return {
    passed: issues.length === 0,
    node: { version: process.version, supported: nodeSupported },
    nodeModulesInstalled,
    ffmpeg: { available: ffmpegAvailable, filters, encoders },
    ffprobe: { available: ffprobeAvailable },
    fonts,
    optionalSkills: { videoShotcraftInstalled },
    warnings,
    issues,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.log('用法：npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-env.ts [--strict-fonts]');
  } else {
    const strictFonts = args.includes('--strict-fonts');
    checkEnvironment({ strictFonts }).then(report => {
      console.log(JSON.stringify(report, null, 2));
      if (!report.passed) process.exitCode = 1;
    }).catch(error => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
  }
}
