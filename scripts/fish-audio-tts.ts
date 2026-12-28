import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createFishAudioSynthesizer } from '../src/server/narration/fish-audio.js';
import { readFishPlan } from './lib/fish-cast.js';

async function main() {
  const { values } = parseArgs({
    options: {
      'text-file': { type: 'string' },
      plan: { type: 'string' },
      policy: { type: 'string' },
      group: { type: 'string' },
      check: { type: 'boolean' },
      output: { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) {
    console.log(`npm run voice:fish -- --text-file 文稿.txt --output 配音.mp3
npm run --silent voice:fish -- --plan 台词.json --check [--policy 片头合同.json]
npm run voice:fish -- --plan voice-plan.json --group 组号 --output 配音.mp3 [--policy 片头合同.json]
--check 只输出分角色计划，不合成。分组模式按角色表传入独立音色，并在音频旁保存 .request.json，不含密钥。`);
    return;
  }
  const textFile = values['text-file'];
  let voice: string | undefined;
  let text: string;
  if (values.plan !== undefined) {
    if (textFile !== undefined) throw new Error('--plan 与 --text-file 不能同时使用。');
    if (values.check && (values.group !== undefined || values.output !== undefined)) throw new Error('--check 只输出整份配音计划。');
    const plan = await readFishPlan(values.plan, { draft: values.check, policyFile: values.policy });
    if (values.check) {
      console.log(JSON.stringify(plan, null, 2));
      return;
    }
    const group = plan.groups.find(g => g.id === values.group);
    if (!group) throw new Error('请用 --group 指定计划内的配音组。');
    ({ voice, text } = group);
  } else {
    if (values.group !== undefined || values.check || values.policy !== undefined) throw new Error('分角色配音须指定 --plan。');
    if (!textFile) throw new Error('请指定 --text-file 文稿.txt 或 --plan voice-plan.json。');
    text = (await readFile(textFile, 'utf8')).trim();
  }
  if (!text) throw new Error('文稿为空。');
  if (!values.output) throw new Error('请指定 --output 配音.mp3。');
  const output = path.resolve(values.output);
  if (path.extname(output).toLowerCase() !== '.mp3') throw new Error('输出文件名须以 .mp3 结尾。');

  try { loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url))); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const apiKey = process.env.OPENROUTER_API_KEY?.trim() || process.env.OPENROUTER_APIKEY?.trim();
  if (!apiKey) throw new Error('请在项目的 .env 或当前环境中设置 OPENROUTER_API_KEY。');

  const record = output + '.request.json';
  for (const file of voice ? [output, record] : [output]) {
    const existing = await lstat(file).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
      return undefined;
    });
    if (existing) throw new Error('输出文件已存在，请换一个文件名。');
  }

  await mkdir(path.dirname(output), { recursive: true });
  if (process.env.HTTPS_PROXY || process.env.https_proxy) http.setGlobalProxyFromEnv?.();
  // A role group fits in one request. Capture the sent body, never request headers.
  let request: { endpoint: string; body: unknown } | undefined;
  const synthesize = createFishAudioSynthesizer({
    apiKey, voice: process.env.OPENROUTER_TTS_VOICE?.trim() || undefined,
    fetch: voice ? async (url, init) => {
      request = { endpoint: String(url), body: JSON.parse(String(init?.body)) };
      return fetch(url, init);
    } : undefined,
  });
  try {
    await synthesize(text, output, voice);
    if (request) await writeFile(record, JSON.stringify(request, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  }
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
