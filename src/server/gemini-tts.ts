import { decodeNarrationPcm, narrationSampleRate, type SpeechSynthesizer } from './narration.js';
import { createGeminiSpeechRequest, geminiLedaProfile } from './narration/gemini-tts.js';

export const defaultGeminiTts = { model: geminiLedaProfile.model, voice: geminiLedaProfile.voice };

export function createGeminiSpeechSynthesizer(options: {
  apiKey: string;
  model: string;
  voice?: string;
  style?: string;
  fetch?: typeof fetch;
}): SpeechSynthesizer {
  const { model, voice = defaultGeminiTts.voice, style } = options;
  const request = createGeminiSpeechRequest(options);
  return async text => {
    const { data, mimeType } = await request(text, { model, voice, style }, narrationSampleRate);
    if (mimeType?.split(';')[0].trim().toLowerCase() !== 'audio/l16') {
      throw new Error('Gemini TTS 未返回约定的 PCM 音频。');
    }
    return decodeNarrationPcm(data, 'Gemini TTS');
  };
}
