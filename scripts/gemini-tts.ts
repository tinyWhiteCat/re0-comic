import { lstat, mkdir, readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createGeminiSynthesizer, geminiLedaProfile } from '../src/server/narration/gemini-tts.js';

async function main() {
  const { values } = parseArgs({
    options: {
      'text-file': { type: 'string' },
      output: { type: 'string' },
      profile: { type: 'string' },
      model: { type: 'string' },
      voice: { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) {
    console.log('npm run voice:gemini -- --text-file 文稿.txt --output 配音.wav [--profile leda | [--model 模型] [--voice 音色]]');
    return;
  }
  if (values.profile !== undefined && values.profile !== 'leda') throw new Error('--profile 目前支持 leda。');
  const profile = values.profile === 'leda' ? geminiLedaProfile : undefined;
  if (profile && (values.model !== undefined || values.voice !== undefined)) {
    throw new Error('使用 --profile leda 时，请省略 --model 和 --voice。');
  }
  const textFile = values['text-file'];
  if (!textFile || !values.output) throw new Error('请指定 --text-file 文稿.txt 和 --output 配音.wav。');
  const output = path.resolve(values.output);
  if (path.extname(output).toLowerCase() !== '.wav') throw new Error('输出文件名须以 .wav 结尾。');

  try { loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url))); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const apiKey = process.env.GEMINI_API_KEY?.trim() || process.env.GEMINI_API_EKY?.trim();
  if (!apiKey) throw new Error('请在项目的 .env 或当前环境中设置 GEMINI_API_KEY。');

  const text = (await readFile(textFile, 'utf8')).trim();
  if (!text) throw new Error('文稿为空。');
  const existing = await lstat(output).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  });
  if (existing) throw new Error('输出文件已存在，请换一个文件名。');

  await mkdir(path.dirname(output), { recursive: true });
  if (process.env.HTTPS_PROXY || process.env.https_proxy) http.setGlobalProxyFromEnv?.();
  const settings = profile ? {} : {
    model: values.model?.trim() || process.env.GEMINI_TTS_MODEL?.trim() || undefined,
    voice: values.voice?.trim() || process.env.GEMINI_TTS_VOICE?.trim() || undefined,
  };
  const synthesize = createGeminiSynthesizer({ apiKey, ...settings });
  try { await synthesize(text, output, profile); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('输出文件已存在，请换一个文件名。');
    throw error;
  }
  console.log(`配音已保存到 ${output}`);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
