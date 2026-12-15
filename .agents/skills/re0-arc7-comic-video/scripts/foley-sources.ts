import { z } from 'zod';
import { summarizeAmbience } from './ambience-coverage.js';

const text = z.string().trim().min(1);
const key = z.union([text, z.number()]).transform(String);
const effect = z.looseObject({
  id: text, file: key.optional(), first: z.number().nonnegative().optional(),
});
const planSchema = z.object({
  fps: z.number().positive(), duration: z.number().positive().optional(), events: z.array(z.looseObject({ track: text })),
});

function addSource(index: Map<string, string[]>, file: string, id: string) {
  const ids = index.get(file) ?? [];
  ids.push(id);
  index.set(file, ids);
}

function repeated(index: Map<string, string[]>) {
  return [...index].filter(([, ids]) => ids.length > 1)
    .map(([file, ids]) => ({ file, count: ids.length, ids })).sort((a, b) => b.count - a.count);
}

export function readEffects(plan: unknown) {
  const { fps, duration, events } = planSchema.parse(plan);
  const effects = new Map<string, z.infer<typeof effect>>();
  const sources = new Map<string, string[]>();
  for (const event of events) {
    if (event.track !== 'effects') continue;
    const e = effect.parse(event);
    if (effects.has(e.id)) throw Error('拟音事件编号重复 ' + e.id);
    effects.set(e.id, e);
    if (e.file !== undefined) addSource(sources, e.file, e.id);
  }
  return { fps, duration, effects, sourceReuse: repeated(sources) };
}

const material = z.union([key, z.object({
  material: key.optional(), file: key.optional(), id: key.optional(),
}).transform(l => l.material ?? l.file ?? l.id)]);
const detail = z.object({
  layers: z.array(material).optional(), sources: z.array(material).optional(),
});
const layerPlan = z.object({
  fps: z.number().positive().optional(),
  events: z.array(detail.extend({ id: text, file: text.optional(), start: z.number().nonnegative().optional() })),
});

function resolveAliases(input: unknown) {
  const map = new Map(Object.entries(z.record(text, key).parse(input)));
  for (const name of map.keys()) {
    const seen = new Set<string>();
    let current = name;
    while (map.has(current)) {
      if (seen.has(current)) throw Error('素材别名循环引用 ' + current);
      seen.add(current);
      current = map.get(current)!;
    }
    map.set(name, current);
  }
  return (name: string) => map.get(name) ?? name;
}

type AuditOptions = { aliases?: unknown; layers?: unknown[]; ambience?: unknown };

export function summarizeFoleySources(plan: unknown, options: AuditOptions = {}) {
  const { fps, duration, effects, sourceReuse } = readEffects(plan);
  const resolve = resolveAliases(options.aliases ?? {});
  const manifests = new Map<string, z.infer<typeof detail>>();
  for (const input of options.layers ?? []) {
    const layers = layerPlan.parse(input);
    if (layers.fps !== undefined && layers.fps !== fps) throw Error('分层清单与音效表的帧率不符。');
    for (const entry of layers.events) {
      const event = effects.get(entry.id);
      if (!event) throw Error('音效表缺少分层事件 ' + entry.id);
      if (manifests.has(entry.id)) throw Error('分层清单重复绑定 ' + entry.id);
      if (entry.file && typeof event.source === 'string' &&
          event.source !== entry.file && !event.source.endsWith('/' + entry.file)) {
        throw Error(entry.id + ' 分层文件与音效表的 source 不符。');
      }
      if (entry.start !== undefined && typeof event.start === 'number' && Math.abs(entry.start - event.start) > 1e-6) {
        throw Error(entry.id + ' 分层清单与音效表的起点不符。');
      }
      manifests.set(entry.id, entry);
    }
  }

  const materials = new Map<string, string[]>();
  const layerCounts: { id: string; layers: number }[] = [];
  const missingDetails: string[] = [];
  for (const event of effects.values()) {
    const { id, file } = event;
    const embedded = detail.parse(event);
    const extra = manifests.get(id);
    if (embedded.layers?.length && extra?.layers?.length) {
      throw Error(id + ' 在音效表和分层清单中重复提供声层，请只提供一份。');
    }
    const layers = embedded.layers?.length ? embedded.layers : extra?.layers ?? [];
    if (layers.length) layerCounts.push({ id, layers: layers.length });
    const raw = [...layers, ...(embedded.sources ?? []), ...(extra?.sources ?? [])];
    if (!raw.length || raw.includes(undefined)) missingDetails.push(id);
    // The same recording can occur in the file, the credits and many layers of one event.
    const names = new Set<string>();
    for (const name of [file, ...raw]) if (name !== undefined) names.add(resolve(name));
    for (const name of names) addSource(materials, name, id);
  }
  return { effects: effects.size, sourceReuse, materialReuse: repeated(materials), missingDetails,
    layerCounts: layerCounts.sort((a, b) => b.layers - a.layers),
    ...(options.ambience !== undefined && { ambience: summarizeAmbience(options.ambience, { fps, duration }) }),
    listeningReview: 'required' };
}
