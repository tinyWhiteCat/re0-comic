import { z } from 'zod';
import { saveSpeechTrack, speechBatches } from './audio-track.js';

export const defaultGeminiTtsModel = 'gemini-3.8-flash-tts';
export const defaultGeminiTtsVoice = 'Achernar';
export const defaultGeminiTtsStyle = '自然清晰地叙述，语气温柔，语速适中。';
type GeminiTtsProfile = Readonly<{ model: string; voice: string; style?: string }>;
export const geminiLedaProfile: GeminiTtsProfile = {
  model: defaultGeminiTtsModel,
  voice: 'Leda',
  style: '清透柔和，语气亲近，像和朋友聊天。轻快带一点笑意，句子连贯，句尾放柔。',
};
export type GeminiSynthesizer = (text: string, output: string, profile?: GeminiTtsProfile) => Promise<void>;

export class GeminiTtsError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

const speechUrl = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const outputSchema = z.object({
  status: z.literal('completed'),
  steps: z.array(z.object({
    type: z.string(),
    content: z.array(z.object({
      type: z.string(),
      mime_type: z.string().optional(),
      data: z.string().optional(),
    })).optional(),
  })),
});

function requestError(status: number) {
  if (status === 429) return new GeminiTtsError('Gemini 配音额度或请求频率已达上限，请稍后重试。', 429);
  if (status === 401 || status === 403) return new GeminiTtsError('Gemini 配音鉴权失败，请检查服务端密钥和模型权限。');
  if (status === 400 || status === 404) return new GeminiTtsError(`Gemini 未接受配音请求，请检查模型和音色配置（HTTP ${status}）。`);
  return new GeminiTtsError(`Gemini 配音请求失败（HTTP ${status}）。`);
}

export function createGeminiSpeechRequest(options: { apiKey: string; fetch?: typeof fetch }) {
  const { apiKey, fetch: request = globalThis.fetch } = options;
  return async (text: string, { model, voice, style }: GeminiTtsProfile, sampleRate?: number) => {
    const signal = AbortSignal.timeout(180_000);
    let response: Response;
    try {
      response = await request(speechUrl, {
        method: 'POST',
        headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          store: false,
          input: [{
            type: 'user_input',
            content: [{
              type: 'text',
              text,
              annotations: style ? [{ type: 'speech_metadata', style }] : undefined,
            }],
          }],
          response_format: sampleRate === undefined ? { type: 'audio' } : { type: 'audio', mime_type: 'audio/l16', sample_rate: sampleRate },
          generation_config: { speech_config: [{ voice }] },
        }),
        redirect: 'error',
        signal,
      });
    } catch {
      if (signal.aborted) throw new GeminiTtsError('Gemini 配音超时，请缩短稿件后重试。', 504);
      throw new GeminiTtsError('无法连接 Gemini 配音服务，请检查网络。');
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw requestError(response.status);
    }
    const raw: unknown = await response.json().catch(() => {
      if (signal.aborted) throw new GeminiTtsError('Gemini 配音超时，请缩短稿件后重试。', 504);
      throw new GeminiTtsError('Gemini 返回的配音响应格式无效。');
    });
    const result = outputSchema.safeParse(raw);
    if (!result.success) throw new GeminiTtsError('Gemini 未完成本次配音，请重试。');
    const audio = result.data.steps.filter(step => step.type === 'model_output')
      .flatMap(step => step.content ?? []).findLast(part => part.type === 'audio');
    if (!audio?.data) throw new GeminiTtsError('Gemini 配音响应中没有音频。');
    return { data: audio.data, mimeType: audio.mime_type };
  };
}

export function createGeminiSynthesizer(options: {
  apiKey: string;
  model?: string;
  voice?: string;
  fetch?: typeof fetch;
}): GeminiSynthesizer {
  const { model = defaultGeminiTtsModel, voice = defaultGeminiTtsVoice } = options;
  const defaultProfile = { model, voice, style: defaultGeminiTtsStyle };
  const request = createGeminiSpeechRequest(options);

  async function synthesize(text: string, profile: GeminiTtsProfile) {
    const { data: speech } = await request(text, profile);
    const wav = Buffer.from(speech, 'base64');
    if (wav.toString('base64') !== speech || wav.length <= 44 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
      throw new GeminiTtsError('Gemini 返回了无效的 WAV 配音。');
    }
    return wav;
  }

  return async (text, output, profile = defaultProfile) => {
    const batches = speechBatches(text, 2000);
    if (!batches.length) throw new GeminiTtsError('请先填写要朗读的文本。', 400);
    await saveSpeechTrack({
      output, format: 'wav', batches, synthesize: input => synthesize(input, profile),
      invalidAudio: () => new GeminiTtsError('Gemini 返回了无法解码的 WAV 配音。'),
    });
  };
}
