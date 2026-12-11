import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { maxSceneDuration } from '../../shared/project.js';
import { run } from '../media.js';
import { narrationSampleRate, type SpeechSynthesizer } from '../narration.js';
import { saveSpeechTrack, speechBatches } from './audio-track.js';

export const fishAudioModel = 'fish-audio/s3-pro:free';
export const fishAudioVoiceA = '26c259f0f07247c98899ae4cfa1774be';
export type FishAudioSynthesizer = (text: string, output: string, voice?: string) => Promise<void>;

export class FishAudioError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

const speechUrl = 'https://openrouter.ai/api/v1/audio/speech';

function requestError(status: number) {
  if (status === 429) return new FishAudioError('OpenRouter 免费配音额度或请求频率已达上限，请稍后重试。', 429);
  if (status === 401 || status === 403) return new FishAudioError('OpenRouter 配音鉴权失败，请检查服务端密钥和模型权限。');
  if (status === 402) return new FishAudioError('OpenRouter 拒绝了请求，请检查账户余额和免费模型额度。');
  if (status === 404) return new FishAudioError('OpenRouter 暂无可用的 Fish Audio S3 Pro 免费端点。');
  return new FishAudioError(`OpenRouter 配音请求失败（HTTP ${status}）。`);
}

export function createFishAudioSynthesizer(options: { apiKey: string; voice?: string; fetch?: typeof fetch }): FishAudioSynthesizer {
  const { apiKey, voice: defaultVoice, fetch: request = globalThis.fetch } = options;

  async function synthesize(input: string, voice?: string) {
    const signal = AbortSignal.timeout(180_000);
    let response: Response;
    try {
      response = await request(speechUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: fishAudioModel,
          input,
          voice,
          response_format: 'mp3',
          provider: { only: ['fish-audio'] },
        }),
        redirect: 'error',
        signal,
      });
    } catch {
      if (signal.aborted) throw new FishAudioError('OpenRouter 配音超时，请缩短稿件后重试。', 504);
      throw new FishAudioError('无法连接 OpenRouter 配音服务，请检查网络。');
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw requestError(response.status);
    }
    const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (contentType !== 'audio/mpeg' && contentType !== 'audio/mp3' && contentType !== 'application/octet-stream') {
      await response.body?.cancel().catch(() => {});
      throw new FishAudioError('OpenRouter 配音响应的格式无效。');
    }
    try {
      return Buffer.from(await response.arrayBuffer());
    } catch {
      if (signal.aborted) throw new FishAudioError('OpenRouter 配音超时，请缩短稿件后重试。', 504);
      throw new FishAudioError('OpenRouter 配音传输中断，请重试。');
    }
  }

  return async (text, output, voice = defaultVoice) => {
    const batches = speechBatches(text, 4000);
    if (!batches.length) throw new FishAudioError('请先填写要朗读的文本。', 400);
    await saveSpeechTrack({
      output, format: 'mp3', batches,
      synthesize: input => synthesize(input, voice),
      invalidAudio: () => new FishAudioError('OpenRouter 返回了无法解码的 MP3 配音。'),
    });
  };
}

export function createFishAudioSpeechSynthesizer(synthesize: FishAudioSynthesizer, voice?: string): SpeechSynthesizer {
  return async text => {
    const directory = await mkdtemp(path.join(tmpdir(), 're0-fish-speech-'));
    try {
      await synthesize(text, path.join(directory, 'source.mp3'), voice);
      await run('ffmpeg', [
        '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file', '-f', 'mp3', '-i', 'source.mp3',
        '-map', '0:a:0', '-t', String(maxSceneDuration + 1), '-c:a', 'pcm_s16le', '-ar', String(narrationSampleRate),
        '-ac', '1', '-f', 's16le', 'speech.pcm',
      ], directory);
      const pcm = await readFile(path.join(directory, 'speech.pcm'));
      if (!pcm.length) throw new FishAudioError('Fish Audio 返回的配音没有声音数据。');
      return pcm;
    } catch (error) {
      if (error instanceof FishAudioError) throw error;
      throw new FishAudioError('无法读取 Fish Audio 配音。');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  };
}
