import express, { type ErrorRequestHandler } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { access, mkdir, readFile, readdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { cameraPlanSchema, type CameraPlan } from '../shared/camera.js';
import { narrationVoiceSelectionSchema, projectSchema, renderProviderSchema, saveSchema, type NarrationVoice, type Project } from '../shared/project.js';
import { defaultGeminiTts } from './gemini-tts.js';
import { renderVideo, validateMedia } from './media.js';
import { writeNarration, type SpeechSynthesizer } from './narration.js';
import { createFishAudioSpeechSynthesizer, fishAudioVoiceA, type FishAudioSynthesizer } from './narration/fish-audio.js';
import { defaultGeminiTtsVoice } from './narration/gemini-tts.js';
import { openAICameraProfile, type CameraPlanner } from './openai-camera.js';

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const idSchema = z.string().regex(/^[a-f0-9]{32}$/);
const fileSchema = z.string().regex(/^(?:[a-f0-9]{32}\.(?:png|jpg|webp|mp3|wav|m4a)|render\.mp4|subtitles\.srt)$/);
const uploadSchema = z.object({
  extension: z.enum(['png', 'jpg', 'jpeg', 'webp', 'mp3', 'wav', 'm4a']),
  content: z.string().min(4).refine(value => value.length % 4 === 0 && !/[^A-Za-z0-9+/=]/.test(value), '无效的 Base64 文件'),
});
const renderSchema = z.object({ provider: renderProviderSchema.default('local') });
const narrationSchema = narrationVoiceSelectionSchema.partial();
const cachedPlanSchema = z.object({ signature: z.string(), plan: cameraPlanSchema });
const narrationTempName = 'narration.tmp';

export async function createApp(options: {
  dataDir: string;
  webDir?: string;
  openai?: { model: string; plan: CameraPlanner };
  gemini?: {
    model: string;
    synthesize: SpeechSynthesizer;
    configured?: { model: string; voice: string; synthesize: SpeechSynthesizer };
  };
  mimo?: SpeechSynthesizer;
  fish?: FishAudioSynthesizer;
}) {
  const { dataDir, openai, gemini, mimo, fish } = options;
  const synthesizers: Record<NarrationVoice, SpeechSynthesizer | undefined> = {
    Leda: gemini?.synthesize,
    冰糖: mimo,
    'fish-a': fish && createFishAudioSpeechSynthesizer(fish, fishAudioVoiceA),
    service: fish && createFishAudioSpeechSynthesizer(fish),
    gemini: gemini?.configured?.synthesize,
  };
  const voiceKeys: Record<NarrationVoice, string> = {
    Leda: 'GEMINI_API_KEY',
    冰糖: 'MIMO_API_KEY',
    'fish-a': 'OPENROUTER_API_KEY',
    service: 'OPENROUTER_API_KEY',
    gemini: 'GEMINI_API_KEY',
  };
  const voiceOptions = [
    { value: 'Leda', label: 'Gemini · Leda（清透亲切）', configured: !!gemini },
    { value: '冰糖', label: '冰糖 · 小米 MiMo', configured: !!mimo },
    { value: 'fish-a', label: 'fish温柔女声', configured: !!fish },
    { value: 'service', label: 'Fish Audio · 服务端默认音色', configured: !!fish },
    { value: 'gemini', label: `Gemini · ${gemini?.configured?.voice ?? defaultGeminiTtsVoice}`, configured: !!gemini?.configured },
  ] satisfies Array<{ value: NarrationVoice; label: string; configured: boolean }>;
  const defaultVoice = voiceOptions.find(option => option.configured)?.value ?? 'Leda';
  await mkdir(dataDir, { recursive: true });
  const app = express();
  app.disable('x-powered-by');
  const queues = new Map<string, Promise<unknown>>();
  const jobs = new Set<Promise<void>>();
  const directory = (id: string) => path.join(dataDir, idSchema.parse(id));
  async function read(id: string): Promise<Project> {
    try { return projectSchema.parse(JSON.parse(await readFile(path.join(directory(id), 'project.json'), 'utf8'))); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new HttpError(404, '项目不存在');
      throw error;
    }
  }
  async function save(project: Project) {
    const dir = directory(project.id);
    await writeFile(path.join(dir, 'project.tmp'), JSON.stringify(project, null, 2), 'utf8');
    await rename(path.join(dir, 'project.tmp'), path.join(dir, 'project.json'));
  }
  async function serialize<T>(id: string, action: () => Promise<T>): Promise<T> {
    const next = (queues.get(id) ?? Promise.resolve()).catch(() => {}).then(action);
    queues.set(id, next);
    try { return await next; }
    finally { if (queues.get(id) === next) queues.delete(id); }
  }
  async function list() {
    const entries = await readdir(dataDir, { withFileTypes: true });
    const projects = await Promise.all(entries.filter(entry => entry.isDirectory() && idSchema.safeParse(entry.name).success).map(entry => read(entry.name)));
    return projects.sort((a, b) => b.id.localeCompare(a.id));
  }
  async function checkAssets(project: Project) {
    for (const file of [...project.scenes.map(scene => scene.image), ...(project.audio ? [project.audio] : [])]) {
      try { await access(path.join(directory(project.id), file)); }
      catch { throw new HttpError(400, '项目素材不存在，请重新导入'); }
    }
  }
  async function planCamera(dir: string, project: Project): Promise<CameraPlan> {
    if (!openai) throw new Error('服务器尚未配置 OPENAI_API_KEY');
    const assets = await Promise.all(project.scenes.map(async ({ image }) => {
      const { size, mtimeMs, ctimeMs } = await stat(path.join(dir, image));
      return [size, mtimeMs, ctimeMs];
    }));
    const signature = createHash('sha256')
      .update(JSON.stringify([openAICameraProfile(openai.model).cacheRevision, openai.model, project.ratio, project.scenes, assets]))
      .digest('hex');
    const cache = path.join(dir, 'openai-camera-plan.json');
    const fits = (plan: CameraPlan) => plan.shots.length === project.scenes.length && plan.shots.every((shot, index) => shot.index === index);
    const cached = await readFile(cache, 'utf8').then(text => cachedPlanSchema.safeParse(JSON.parse(text))).catch(() => null);
    if (cached?.success && cached.data.signature === signature && fits(cached.data.plan)) return cached.data.plan;
    const result = cameraPlanSchema.safeParse(await openai.plan(dir, project));
    if (!result.success || !fits(result.data)) throw new Error('OpenAI 返回的运镜方案无效或分镜顺序不符，请重试');
    await writeFile(`${cache}.tmp`, JSON.stringify({ signature, plan: result.data }), 'utf8');
    await rename(`${cache}.tmp`, cache);
    return result.data;
  }
  async function finishRender(project: Project) {
    let error: string | null = null;
    try {
      const dir = directory(project.id);
      const plan = project.renderProvider === 'openai' ? await planCamera(dir, project) : undefined;
      await renderVideo(dir, project, plan);
    } catch (cause) { error = cause instanceof Error ? cause.message : '合成失败'; }
    await serialize(project.id, async () => {
      await save({ ...project, status: error ? 'failed' : 'done', error });
    });
  }
  function narrationFailed(project: Project, error: string): Project {
    const job = { status: 'failed' as const, error };
    return { ...project, narrationJob: job, geminiTts: project.geminiTts ? job : undefined };
  }
  async function finishNarration(project: Project, synthesize: SpeechSynthesizer) {
    const dir = directory(project.id);
    const temp = path.join(dir, narrationTempName);
    try {
      const scenes = await writeNarration(temp, project.scenes, synthesize);
      const audio = `${randomUUID().replaceAll('-', '')}.wav`;
      const file = path.join(dir, audio);
      await serialize(project.id, async () => {
        await rename(temp, file);
        try {
          await save({
            ...project, scenes, audio, narrationAudioVoice: project.narrationVoice,
            status: 'draft', renderProvider: undefined, error: null, narrationJob: undefined, geminiTts: undefined,
          });
        } catch (error) {
          await rm(file, { force: true }).catch(console.error);
          throw error;
        }
      });
    } catch (cause) {
      await rm(temp, { force: true }).catch(console.error);
      const systemError = !!(cause as NodeJS.ErrnoException | null)?.code;
      if (systemError) console.error(cause);
      const error = cause instanceof Error && !systemError ? cause.message : '无法保存配音，请重试。';
      await serialize(project.id, () => save(narrationFailed(project, error)));
    }
  }
  // Generation jobs do not survive a service restart. Preserve interrupted drafts.
  for (const project of await list()) {
    if (project.status === 'rendering') await save({ ...project, status: 'failed', error: '服务已重启，请重新合成' });
    else if ((project.narrationJob ?? project.geminiTts)?.status === 'generating') {
      const tempName = project.narrationJob ? narrationTempName : 'gemini-tts.tmp';
      await rm(path.join(directory(project.id), tempName), { force: true });
      await save(narrationFailed(project, '服务已重启，请重新生成配音。'));
    }
  }
  app.use((req, res, next) => {
    const origin = req.get('origin');
    const allowed = new Set([`http://${req.get('host')}`, 'http://127.0.0.1:5173', 'http://localhost:5173']);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && origin && !allowed.has(origin)) {
      res.status(403).json({ error: '不允许跨来源请求' }); return;
    }
    next();
  });
  app.use(express.json({ limit: '40mb' }));
  app.get('/api/health', (_req, res) => { res.json({ status: 'ok' }); });
  app.get('/api/render-options', (_req, res) => {
    res.json({ openai: { configured: !!openai, model: openai?.model ?? null } });
  });
  app.get('/api/tts-options', (_req, res) => {
    res.json({
      configured: !!gemini, model: gemini?.model ?? defaultGeminiTts.model, voice: defaultGeminiTts.voice,
      defaultVoice, voices: voiceOptions,
    });
  });
  app.get('/api/projects', async (_req, res) => { res.json(await list()); });
  app.post('/api/projects', async (req, res) => {
    const { title } = z.object({ title: z.string().max(100).default('未命名作品') }).parse(req.body);
    const project: Project = { id: randomUUID().replaceAll('-', ''), title, ratio: 'portrait', scenes: [], audio: null, status: 'draft' };
    await mkdir(directory(project.id));
    await save(project);
    res.json(project);
  });
  app.post('/api/projects/:id/:action', async (req, res) => {
    const id = idSchema.parse(req.params.id);
    const result = await serialize(id, async () => {
      let project = await read(id);
      if (project.status === 'rendering') throw new HttpError(409, '正在合成，请完成后再修改');
      if ((project.narrationJob ?? project.geminiTts)?.status === 'generating') throw new HttpError(409, '正在生成配音，请完成后再修改');
      project.narrationJob = undefined;
      project.geminiTts = undefined;
      let runJob: ((snapshot: Project) => Promise<void>) | undefined;
      switch (req.params.action) {
        case 'save': {
          const { removeAudio, ...values } = saveSchema.parse(req.body);
          project = { ...project, ...values, audio: removeAudio ? null : project.audio, status: 'draft', renderProvider: undefined, error: null };
          if (removeAudio) project.narrationAudioVoice = undefined;
          await checkAssets(project);
          break;
        }
        case 'upload': {
          const body = uploadSchema.parse(req.body);
          const extension = body.extension === 'jpeg' ? 'jpg' : body.extension;
          const isImage = ['png', 'jpg', 'webp'].includes(extension);
          if (isImage && project.scenes.length >= 100) throw new HttpError(400, '最多添加 100 个分镜');
          const content = Buffer.from(body.content, 'base64');
          if (content.toString('base64') !== body.content) throw new HttpError(400, '无效的 Base64 文件');
          if (content.length > 25 * 1024 * 1024) throw new HttpError(413, '单文件最多 25 MB');
          const name = `${randomUUID().replaceAll('-', '')}.${extension}`;
          const file = path.join(directory(id), name);
          await writeFile(file, content);
          try { await validateMedia(file, isImage); }
          catch { await unlink(file); throw new HttpError(400, '无法读取媒体文件，请检查格式或图片尺寸'); }
          if (isImage) project.scenes.push({ image: name, text: '', duration: 4 });
          else {
            project.audio = name;
            project.narrationAudioVoice = undefined;
          }
          project.status = 'draft';
          project.renderProvider = undefined;
          project.error = null;
          break;
        }
        case 'render': {
          const { provider } = renderSchema.parse(req.body ?? {});
          if (provider === 'openai' && !openai) throw new HttpError(503, '服务器尚未配置 OPENAI_API_KEY');
          if (!project.scenes.length) throw new HttpError(400, '请至少添加一个分镜');
          await checkAssets(project);
          project.status = 'rendering';
          project.renderProvider = provider;
          project.error = null;
          runJob = finishRender;
          break;
        }
        case 'narration-voice': {
          const { voice } = narrationVoiceSelectionSchema.parse(req.body);
          project.narrationVoice = voice;
          break;
        }
        case 'narration':
        case 'gemini-tts': {
          const legacy = req.params.action === 'gemini-tts';
          const voice = legacy ? 'Leda' : narrationSchema.parse(req.body ?? {}).voice ?? project.narrationVoice ?? defaultVoice;
          const synthesize = synthesizers[voice];
          if (!synthesize) throw new HttpError(503, `服务器尚未配置 ${voiceKeys[voice]}`);
          if (!project.scenes.some(scene => scene.text)) throw new HttpError(400, '请先为至少一个分镜填写解说');
          project.narrationVoice = voice;
          project.narrationJob = { status: 'generating' };
          if (legacy) project.geminiTts = project.narrationJob;
          runJob = snapshot => finishNarration(snapshot, synthesize);
          break;
        }
        default: throw new HttpError(404, '未知操作');
      }
      await save(project);
      if (runJob) {
        const job = runJob(structuredClone(project));
        jobs.add(job);
        void job.finally(() => jobs.delete(job)).catch(console.error);
      }
      return project;
    });
    res.json(result);
  });
  app.get('/files/:id/:name', async (req, res) => {
    const id = idSchema.parse(req.params.id);
    const name = fileSchema.parse(req.params.name);
    await read(id);
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(path.join(directory(id), name), error => {
      if (error && !res.headersSent) res.status(404).json({ error: '文件不存在' });
    });
  });
  app.use('/api', (_req, res) => { res.status(404).json({ error: '未知接口' }); });
  if (options.webDir) app.use(express.static(options.webDir));
  if (options.webDir) app.get(['/gallery', '/gallery/'], (_req, res) => { res.sendFile(path.resolve(options.webDir!, 'index.html')); });
  const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (error instanceof z.ZodError) { res.status(400).json({ error: error.issues[0]?.message ?? '请求无效' }); return; }
    if (error instanceof HttpError) { res.status(error.status).json({ error: error.message }); return; }
    const status = (error as { status?: number })?.status;
    if (status === 413 || status === 400) { res.status(status).json({ error: status === 413 ? '请求最大为 40 MB' : '请求格式无效' }); return; }
    console.error(error);
    res.status(500).json({ error: '服务器处理失败' });
  };
  app.use(errorHandler);
  return { app, waitForJobs: () => Promise.all([...jobs]) };
}
