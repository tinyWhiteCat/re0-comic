import { link, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { run } from '../media.js';

export function speechBatches(text: string, batchSize: number): string[] {
  const characters = Array.from(text.trim());
  const batches: string[] = [];
  for (let start = 0; start < characters.length;) {
    let end = Math.min(start + batchSize, characters.length);
    if (end < characters.length) {
      const searchStart = start + Math.floor(batchSize / 2);
      const boundary = characters.slice(searchStart, end).findLastIndex(character => /[\n。！？；.!?;]/.test(character));
      if (boundary >= 0) end = searchStart + boundary + 1;
    }
    const input = characters.slice(start, end).join('').trim();
    if (input) batches.push(input);
    start = end;
  }
  return batches;
}

export async function saveSpeechTrack(options: {
  output: string;
  format: 'mp3' | 'wav';
  batches: string[];
  synthesize: (input: string) => Promise<Buffer>;
  invalidAudio: () => Error;
}) {
  const { output, format, batches, synthesize, invalidAudio } = options;
  const directory = await mkdtemp(path.join(path.dirname(output), '.narration-'));
  try {
    const parts: string[] = [];
    for (const [index, input] of batches.entries()) {
      const part = `part-${index}.${format}`;
      await writeFile(path.join(directory, part), await synthesize(input));
      try {
        await run('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', '-f', format, '-i', part, '-map', '0:a:0', '-f', 'null', '-'], directory);
      } catch {
        throw invalidAudio();
      }
      parts.push(part);
    }
    let result = parts[0];
    if (parts.length > 1) {
      await writeFile(path.join(directory, 'parts.txt'), parts.map(part => `file '${part}'\n`).join(''));
      result = `narration.${format}`;
      await run('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', '-f', 'concat', '-safe', '1', '-i', 'parts.txt', '-map', '0:a:0', '-c:a', 'copy', result], directory);
    }
    await link(path.join(directory, result), output);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
