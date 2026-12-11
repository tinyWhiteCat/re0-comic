import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { run } from '../src/server/media';
import { createGeminiSynthesizer, geminiLedaProfile } from '../src/server/narration/gemini-tts';

const model = 'gemini-3.8-flash-tts';
const voice = 'Achernar';
const apiKey = 'mock-gemini-key';
const upstreamDetails = 'private upstream diagnostic';
let fixtures: string;
let wav: Buffer;

beforeAll(async () => {
  fixtures = await mkdtemp(path.join(tmpdir(), 're0-gemini-test-'));
  const speech = path.join(fixtures, 'sample.wav');
  await run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.2:sample_rate=24000', '-c:a', 'pcm_s16le', speech]);
  wav = await readFile(speech);
});

afterAll(async () => { await rm(fixtures, { recursive: true, force: true }); });

function audioReply(bytes: Buffer) {
  return Response.json({
    status: 'completed',
    steps: [{ type: 'model_output', content: [{ type: 'audio', mime_type: 'audio/wav', data: bytes.toString('base64') }] }],
  });
}

describe('Gemini WAV narration', () => {
  it('saves the returned WAV and sends the transcript with separate style metadata', async () => {
    const fetchSpeech = vi.fn<typeof fetch>().mockResolvedValueOnce(audioReply(wav));
    const output = path.join(fixtures, 'generated.wav');
    await createGeminiSynthesizer({ apiKey, fetch: fetchSpeech })('天亮了。\n\n她走上石桥。', output);
    expect(await readFile(output)).toEqual(wav);
    expect(fetchSpeech).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpeech.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/interactions');
    expect(new Headers(init?.headers).get('x-goog-api-key')).toBe(apiKey);
    expect(init?.method).toBe('POST');
    expect(String(init?.body)).not.toContain(apiKey);
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model,
      store: false,
      input: [{
        type: 'user_input',
        content: [{
          type: 'text',
          text: '天亮了。\n\n她走上石桥。',
          annotations: [{ type: 'speech_metadata', style: expect.any(String) }],
        }],
      }],
      response_format: { type: 'audio' },
      generation_config: { speech_config: [{ voice }] },
    });

  });

  it('joins both WAV responses when the narration exceeds one request', async () => {
    const first = `${'甲'.repeat(1999)}。`;
    const second = '她走上石桥。';
    const fetchSpeech = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(audioReply(wav))
      .mockResolvedValueOnce(audioReply(wav));
    const output = path.join(fixtures, 'joined.wav');
    await createGeminiSynthesizer({ apiKey, fetch: fetchSpeech })(`${first}\n\n${second}`, output);

    expect(fetchSpeech.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).input[0].content[0].text)).toEqual([first, second]);
    const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', output]);
    expect(Number(stdout.trim())).toBeCloseTo(0.4, 2);
  });

  it('uses the saved Leda audition parameters only when the preset is selected', async () => {
    const fetchSpeech = vi.fn<typeof fetch>(async () => audioReply(wav));
    const settings = { model: 'gemini-3.8-flash-lite-tts', voice: 'Kore' };
    const synthesize = createGeminiSynthesizer({ apiKey, ...settings, fetch: fetchSpeech });
    const text = '天亮了。\n\n她走上石桥。';
    await synthesize(text, path.join(fixtures, 'leda.wav'), geminiLedaProfile);
    await synthesize(text, path.join(fixtures, 'configured.wav'));

    const [ledaBody, configuredBody] = fetchSpeech.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(ledaBody).toMatchObject({
      model: 'gemini-3.8-flash-tts',
      input: [{ content: [{
        text: '天亮了。\n\n她走上石桥。',
        annotations: [{ type: 'speech_metadata', style: '清透柔和，语气亲近，像和朋友聊天。轻快带一点笑意，句子连贯，句尾放柔。' }],
      }] }],
      generation_config: { speech_config: [{ voice: 'Leda' }] },
    });
    expect(configuredBody).toMatchObject({
      model: settings.model,
      generation_config: { speech_config: [{ voice: settings.voice }] },
    });
  });

  it.each([
    ['incomplete response', 502, () => Response.json({ status: 'incomplete', steps: [] })],
    ['missing audio', 502, () => Response.json({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: upstreamDetails }] }] })],
    ['undecodable WAV', 502, () => {
      const corrupt = Buffer.from(wav);
      corrupt.write('junk', 12, 'ascii');
      return audioReply(corrupt);
    }],
    ['rate limit', 429, () => new Response(upstreamDetails, { status: 429 })],
  ])('keeps the existing audio when Gemini returns %s', async (_name, status, reply) => {
    const fetchSpeech = vi.fn<typeof fetch>().mockResolvedValueOnce(reply());
    const directory = await mkdtemp(path.join(fixtures, 'failed-'));
    const output = path.join(directory, 'original.wav');
    await writeFile(output, wav);
    const result = createGeminiSynthesizer({ apiKey, fetch: fetchSpeech })('天亮了。', output);
    await expect(result).rejects.toMatchObject({ status, message: expect.not.stringContaining(upstreamDetails) });
    expect(fetchSpeech).toHaveBeenCalledTimes(1);
    expect(await readdir(directory)).toEqual(['original.wav']);
    expect(await readFile(output)).toEqual(wav);
  });
});
