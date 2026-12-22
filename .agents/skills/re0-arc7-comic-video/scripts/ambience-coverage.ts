import { z } from 'zod';

const plan = z.object({
  fps: z.number().positive(),
  duration: z.number().positive(),
  beds: z.array(z.object({
    material: z.string().trim().min(1),
    from: z.number().nonnegative(),
    to: z.number().positive(),
  })),
});

/** Scheduled coverage, including fades. This does not measure audibility. */
export function summarizeAmbience(input: unknown, expected?: { fps?: number; duration?: number }) {
  const { fps, duration, beds } = plan.parse(input);
  const totalFrames = Math.round(duration * fps);
  if (!Number.isSafeInteger(totalFrames) || totalFrames < 1) throw Error('环境声表的全片帧数无效。');
  if (expected?.fps !== undefined && fps !== expected.fps) throw Error('环境声表与音效表的帧率不符。');
  if (expected?.duration !== undefined && totalFrames !== Math.round(expected.duration * fps)) {
    throw Error('环境声表与音效表的全片帧数不符。');
  }

  // [from, to) on the display timeline. Sorting the parsed copy leaves the input untouched.
  const frame = (seconds: number) => Math.min(totalFrames, Math.ceil(seconds * fps - 1e-7));
  const groups = new Map<string, { beds: number; frames: number; end: number }>();
  // A crossfade or source change need not leave a gap in the combined bed.
  let covered = 0, runStart = 0, runEnd = 0;
  let longestRun: { startFrame: number; endFrame: number; seconds: number } | null = null;
  for (const { material, from, to } of beds.sort((a, b) => a.from - b.from)) {
    if (from >= to || (to - duration) * fps > 1e-7) throw Error('环境声「' + material + '」的时间范围无效或越界。');
    const group = groups.get(material) ?? { beds: 0, frames: 0, end: 0 };
    const start = frame(from), end = frame(to);
    group.beds++;
    group.frames += Math.max(0, end - Math.max(start, group.end));
    group.end = Math.max(group.end, end);
    groups.set(material, group);
    if (end <= start || end <= runEnd) continue;
    if (start > runEnd) runStart = start;
    covered += end - Math.max(start, runEnd);
    runEnd = end;
    if (!longestRun || runEnd - runStart > longestRun.endFrame - longestRun.startFrame) {
      longestRun = { startFrame: runStart, endFrame: runEnd, seconds: Number(((runEnd - runStart) / fps).toFixed(2)) };
    }
  }
  const coverage = (frames: number) => ({
    frames,
    seconds: Number((frames / fps).toFixed(2)),
    percent: Number((frames * 100 / totalFrames).toFixed(2)),
  });
  const byMaterial = [...groups].map(([material, { beds, frames }]) => ({
    material, beds, ...coverage(frames),
  })).sort((a, b) => b.frames - a.frames);
  return { fps, duration, totalFrames, byMaterial, overall: { ...coverage(covered), longestRun } };
}
