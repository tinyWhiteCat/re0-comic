import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkEnvironment } from './check-env.js';

test('checks Node, FFmpeg filters/encoders, and font fallback diagnostics', async () => {
  const report = await checkEnvironment({ strictFonts: false });
  assert.equal(report.node.supported, true);
  assert.equal(report.ffmpeg.available, true);
  assert.equal(report.ffmpeg.filters.ass, true);
  assert.equal(report.ffmpeg.filters.perspective, true);
  assert.equal(report.ffmpeg.encoders.libx264, true);
  assert.equal(report.ffprobe.available, true);
  assert.equal(report.fonts.length, 2);
  assert.equal(report.passed, true);
});
