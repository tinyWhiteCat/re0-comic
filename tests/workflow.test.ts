import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server/app';
import { run } from '../src/server/media';
import { createFishAudioSynthesizer } from '../src/server/narration/fish-audio';
import { defaultOpenAICameraModel, type CameraPlanner } from '../src/server/openai-camera';
import type { Project } from '../src/shared/project';

let dataDir: string;
let service: Awaited<ReturnType<typeof createApp>>;
let image: string;
beforeEach(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), 're0-ts-test-'));
  service = await createApp({ dataDir });
  await run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x536a82:s=320x480', '-frames:v', '1', '-threads', '1', path.join(dataDir, 'sample.png')]);
  image = (await readFile(path.join(dataDir, 'sample.png'))).toString('base64');
});
afterEach(async () => {
  await service.waitForJobs();
  await rm(dataDir, { recursive: true, force: true });
});
async function createWithImage() {
  const { body } = await request(service.app).post('/api/projects').send({ title: '测试漫画' }).expect(200);
  const response = await request(service.app).post(`/api/projects/${body.id}/upload`).send({ extension: 'png', content: image }).expect(200);
  return response.body as Project;
}

describe('comic narration workflow', () => {
  it('uploads real media and exports decodable Chinese-subtitled video with padded audio', async () => {
    const project = await createWithImage();
    const route = `/api/projects/${project.id}`;
    project.scenes[0] = { ...project.scenes[0], text: '一场奇妙的冒险，就此开始。', duration: 0.5 };
    await request(service.app).post(`${route}/save`).send({ ...project, ratio: 'landscape' }).expect(200);
    const audio = path.join(dataDir, 'voice.wav');
    await run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.2', audio]);
    await request(service.app).post(`${route}/upload`).send({ extension: 'wav', content: (await readFile(audio)).toString('base64') }).expect(200);
    const response = await request(service.app).post(`${route}/render`).send({}).expect(200);
    expect(response.body.status).toBe('rendering');
    await request(service.app).post(`${route}/save`).send(project).expect(409);
    await service.waitForJobs();
    const { body: list } = await request(service.app).get('/api/projects').expect(200);
    expect(list[0].status, list[0].error).toBe('done');
    const file = path.join(dataDir, project.id, 'render.mp4');
    const { stdout } = await run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]);
    const probe = JSON.parse(stdout);
    expect(probe.streams.find((stream: { codec_type: string }) => stream.codec_type === 'video')).toMatchObject({ width: 1280, height: 720 });
    expect(probe.streams.some((stream: { codec_type: string }) => stream.codec_type === 'audio')).toBe(true);
    expect(Number(probe.format.duration)).toBeCloseTo(0.5, 1);
    const subtitles = await readFile(path.join(dataDir, project.id, 'subtitles.srt'), 'utf8');
    expect(subtitles).toContain('奇妙的冒险');
    expect(subtitles).toContain('00:00:00,000 --> 00:00:00,500');
    await run('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-']);
    await request(service.app).get(`/files/${project.id}/render.mp4`).set('Range', 'bytes=0-99').expect(206);
  });

  it('renders portrait without audio and persists an empty draft without allowing empty renders', async () => {
    const project = await createWithImage();
    project.scenes[0].duration = 0.5;
    const route = `/api/projects/${project.id}`;
    await request(service.app).post(`${route}/save`).send(project).expect(200);
    await request(service.app).post(`${route}/render`).send({}).expect(200);
    await service.waitForJobs();
    const { stdout } = await run('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', path.join(dataDir, project.id, 'render.mp4')]);
    const probe = JSON.parse(stdout);
    expect(probe.streams[0]).toMatchObject({ width: 720, height: 1280 });
    expect(probe.streams).toHaveLength(1);
    await request(service.app).post(`${route}/save`).send({ ...project, scenes: [] }).expect(200);
    await request(service.app).post(`${route}/render`).send({}).expect(400);
  });

  it('rejects damaged media, missing assets, invalid dimensions and unsafe filenames', async () => {
    const project = await createWithImage();
    const route = `/api/projects/${project.id}`;
    await request(service.app).post(`${route}/upload`).send({ extension: 'png', content: Buffer.from('not a png').toString('base64') }).expect(400);
    await request(service.app).post(`${route}/upload`).send({ extension: 'png', content: 'invalid base64!' }).expect(400);
    await request(service.app).post(`${route}/upload`).send({ extension: 'exe', content: image }).expect(400);
    for (const duration of [0, 31, '4']) {
      await request(service.app).post(`${route}/save`).send({ ...project, scenes: [{ ...project.scenes[0], duration }] }).expect(400);
    }
    await request(service.app).post(`${route}/save`).send({ ...project, scenes: [{ ...project.scenes[0], image: '../../README.md' }] }).expect(400);
    await request(service.app).post(`${route}/save`).send({ ...project, scenes: [{ ...project.scenes[0], image: `${'0'.repeat(32)}.png` }] }).expect(400);
    await request(service.app).get(`/files/${project.id}/project.json`).expect(400);
    expect((await readdir(path.join(dataDir, project.id))).filter(name => name.endsWith('.png'))).toHaveLength(1);
  });

  it('serializes simultaneous uploads without dropping scenes and blocks cross-origin writes', async () => {
    const project = await createWithImage();
    await Promise.all([0, 1].map(() => request(service.app).post(`/api/projects/${project.id}/upload`).send({ extension: 'png', content: image }).expect(200)));
    const { body } = await request(service.app).get('/api/projects');
    expect(body[0].scenes).toHaveLength(3);
    await request(service.app).post('/api/projects').set('Origin', 'https://unrelated.example').send({ title: 'no' }).expect(403);
  });

  it('reopens existing JSON drafts and marks an interrupted render as failed on restart', async () => {
    const project = await createWithImage();
    await writeFile(path.join(dataDir, project.id, 'project.json'), JSON.stringify({ ...project, status: 'rendering' }));
    const restarted = await createApp({ dataDir });
    const { body } = await request(restarted.app).get('/api/projects');
    expect(body[0]).toMatchObject({ ...project, status: 'failed', error: '服务已重启，请重新合成' });
  });

  it('reports missing OpenAI configuration without starting a render', async () => {
    const project = await createWithImage();
    await request(service.app).get('/api/render-options').expect(200, { openai: { configured: false, model: null } });
    await request(service.app).post(`/api/projects/${project.id}/render`).send({ provider: 'openai' }).expect(503);
    await request(service.app).get('/api/projects').expect(200, [project]);
  });

  it('generates and renders scene-aligned Fish Audio narration and preserves it on failure', async () => {
    const sample = path.join(dataDir, 'sample.mp3');
    await run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.2', sample]);
    const mp3 = await readFile(sample);
    const fetchSpeech = vi.fn<typeof fetch>(async () => new Response(Uint8Array.from(mp3), { headers: { 'Content-Type': 'audio/mpeg' } }));
    const project = await createWithImage();
    const route = `/api/projects/${project.id}`;
    await request(service.app).post(`${route}/narration`).send({ voice: 'service' }).expect(503);

    service = await createApp({ dataDir, fish: createFishAudioSynthesizer({ apiKey: 'mock-key', fetch: fetchSpeech }) });
    await request(service.app).post(`${route}/narration`).send({ voice: 'service' }).expect(400);
    const { image: artwork } = project.scenes[0];
    const scenes = ['天刚亮。', '', '旅人沿河往前走。'].map(text => ({ image: artwork, text, duration: .5 }));
    await request(service.app).post(`${route}/save`).send({ ...project, scenes }).expect(200);
    const { body: pending } = await request(service.app).post(`${route}/narration`).send({ voice: 'service' }).expect(200);
    expect(pending.narrationJob).toEqual({ status: 'generating' });
    await service.waitForJobs();
    const { body: [generated] } = await request(service.app).get('/api/projects').expect(200);
    expect(generated).toMatchObject({
      status: 'draft', scenes, narrationAudioVoice: 'service', audio: expect.stringMatching(/^[a-f0-9]{32}\.wav$/),
    });
    expect(fetchSpeech).toHaveBeenCalledTimes(2);
    const [url, options] = fetchSpeech.mock.calls[0];
    expect(url).toBe('https://openrouter.ai/api/v1/audio/speech');
    expect(options).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer mock-key' } });
    expect(JSON.parse(options!.body as string)).toEqual({
      model: 'fish-audio/s3-pro:free', input: '天刚亮。', response_format: 'mp3', provider: { only: ['fish-audio'] },
    });
    expect(JSON.parse(String(fetchSpeech.mock.calls[1][1]?.body)).input).toBe('旅人沿河往前走。');
    await request(service.app).get(`/files/${project.id}/${generated.audio}`).expect(200).expect('Content-Type', /audio\/(?:x-)?wav/);
    const directory = path.join(dataDir, project.id);
    const wav = await readFile(path.join(directory, generated.audio));
    expect(wav.length).toBe(44 + 24_000 * 2 * 1.5);
    expect(wav.subarray(44 + 24_000, 44 + 24_000 * 2).equals(Buffer.alloc(24_000))).toBe(true);

    for (const reply of [
      new Response('broken mp3', { headers: { 'Content-Type': 'audio/mpeg' } }),
      new Response('upstream rate limit', { status: 429 }),
    ]) {
      fetchSpeech.mockResolvedValueOnce(reply);
      await request(service.app).post(`${route}/narration`).send({ voice: 'service' }).expect(200);
      await service.waitForJobs();
      const { body: [failed] } = await request(service.app).get('/api/projects').expect(200);
      expect(failed).toMatchObject({ ...generated, narrationJob: { status: 'failed', error: expect.any(String) } });
      expect((await readdir(directory)).sort()).toEqual([artwork, generated.audio, 'project.json'].sort());
    }

    await request(service.app).post(`${route}/render`).send({}).expect(200);
    await service.waitForJobs();
    const { stdout } = await run('ffprobe', [
      '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', path.join(dataDir, project.id, 'render.mp4'),
    ]);
    expect(stdout.trim()).toBe('aac');
  });

  it('uses the selected A preset over the server voice and only accepts known choices', async () => {
    const sample = path.join(dataDir, 'sample.mp3');
    await run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.2', sample]);
    const mp3 = await readFile(sample);
    const fetchSpeech = vi.fn<typeof fetch>(async () => new Response(Uint8Array.from(mp3), { headers: { 'Content-Type': 'audio/mpeg' } }));
    service = await createApp({
      dataDir,
      fish: createFishAudioSynthesizer({ apiKey: 'mock-key', voice: 'server-voice', fetch: fetchSpeech }),
    });
    const project = await createWithImage();
    const route = `/api/projects/${project.id}`;
    project.scenes[0].text = '天刚亮。';
    await request(service.app).post(`${route}/save`).send(project).expect(200);

    await request(service.app).post(`${route}/narration`).send({ voice: 'unknown-voice' }).expect(400);
    expect(fetchSpeech).not.toHaveBeenCalled();
    for (const voice of ['fish-a', 'service']) {
      await request(service.app).post(`${route}/narration`).send({ voice }).expect(200);
      await service.waitForJobs();
    }
    expect(fetchSpeech.mock.calls.map(([, options]) => JSON.parse(options!.body as string).voice)).toEqual([
      '26c259f0f07247c98899ae4cfa1774be', 'server-voice',
    ]);
  });

  it('exports an OpenAI plan through the normal render route and reuses it only for matching inputs', async () => {
    const plan = vi.fn<CameraPlanner>(async (_directory, project) => ({
      shots: project.scenes.map((_, index) => ({ index, camera: 'push_in', focusX: .4, focusY: .5, transition: 'cut' })),
    }));
    const model = defaultOpenAICameraModel;
    service = await createApp({ dataDir, openai: { model, plan } });
    const project = await createWithImage();
    const route = `/api/projects/${project.id}`;
    project.scenes[0] = { ...project.scenes[0], text: '已经确认的解说。', duration: .5 };
    await request(service.app).get('/api/render-options').expect(200, { openai: { configured: true, model } });
    await request(service.app).post(`${route}/save`).send(project).expect(200);
    const directory = path.join(dataDir, project.id);
    const { size, mtimeMs, ctimeMs } = await stat(path.join(directory, project.scenes[0].image));
    const lowEffortSignature = createHash('sha256')
      .update(JSON.stringify([1, model, project.ratio, project.scenes, [[size, mtimeMs, ctimeMs]]])).digest('hex');
    await writeFile(path.join(directory, 'openai-camera-plan.json'), JSON.stringify({
      signature: lowEffortSignature,
      plan: { shots: [{ index: 0, camera: 'hold', focusX: .5, focusY: .5, transition: 'cut' }] },
    }));
    const render = async (provider: 'local' | 'openai') => {
      const { body } = await request(service.app).post(`${route}/render`).send({ provider }).expect(200);
      expect(body).toMatchObject({ status: 'rendering', renderProvider: provider });
      await service.waitForJobs();
      const { body: [result] } = await request(service.app).get('/api/projects').expect(200);
      expect(result.status, result.error).toBe('done');
      expect(result.scenes).toEqual(project.scenes);
    };
    await render('openai');
    await render('openai');
    await render('local');
    expect(plan).toHaveBeenCalledTimes(1);
    project.scenes[0].text = '重新确认的解说。';
    await request(service.app).post(`${route}/save`).send(project).expect(200);
    await render('openai');
    expect(plan).toHaveBeenCalledTimes(2);
    const video = path.join(dataDir, project.id, 'render.mp4');
    await run('ffmpeg', ['-v', 'error', '-xerror', '-i', video, '-f', 'null', '-']);
    await request(service.app).get(`/files/${project.id}/openai-camera-plan.json`).expect(400);
  });

  it('marks an invalid OpenAI plan as failed without exporting a video', async () => {
    service = await createApp({ dataDir, openai: {
      model: 'gpt-5.4-mini',
      plan: async () => ({ shots: [{ index: 2, camera: 'hold', focusX: .5, focusY: .5, transition: 'cut' }] }),
    } });
    const project = await createWithImage();
    await request(service.app).post(`/api/projects/${project.id}/render`).send({ provider: 'openai' }).expect(200);
    await service.waitForJobs();
    const { body: [result] } = await request(service.app).get('/api/projects').expect(200);
    expect(result).toMatchObject({ status: 'failed', error: expect.stringContaining('分镜顺序不符') });
    await request(service.app).get(`/files/${project.id}/render.mp4`).expect(404);
  });
});
