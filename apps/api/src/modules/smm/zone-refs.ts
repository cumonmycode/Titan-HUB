/**
 * Подбор фото зоны под сцену: какие 2–3 ракурса отдать генератору в референсы и как
 * подписать, откуда они сняты. Чистая логика без базы — её легко проверить.
 */
import type { Zone, ZonePhoto } from './knowledge.js'

/** Сколько фото зоны идёт в референсы картинки. */
export const ZONE_REFS = 3

/** Слова без окончаний — грубо, но достаточно, чтобы «бара» нашлось в «от бара к входу». */
const stems = (text: string): Set<string> =>
  new Set(text.toLowerCase().replace(/[^a-zа-яё0-9\s]/gi, ' ').split(/\s+/).filter((w) => w.length >= 3).map((w) => w.slice(0, 5)))

/** Насколько ракурс фото подходит сцене: сколько общих слов у сцены и описания ракурса. */
function viewScore(photo: ZonePhoto, scene: Set<string>): number {
  if (!photo.view.trim() || !scene.size) return 0
  let hits = 0
  for (const w of stems(photo.view)) if (scene.has(w)) hits += 1
  return hits
}

export interface RefOpts {
  /** Номера ракурсов (фото зоны с 1), которые Tai выбрал под сцену. */
  views?: number[]
  /** Текст сцены — по нему добираются фото с похожим описанием ракурса. */
  scene?: string
}

/**
 * Фото зоны для референсов сцены: сначала ракурсы, которые выбрал Tai, потом — у кого
 * описание ракурса ближе к сцене, остальное — по порядку.
 */
export function pickZoneRefs(zone: Zone | undefined, opts: RefOpts = {}): ZonePhoto[] {
  if (!zone) return []
  const chosen = [...new Set((opts.views ?? []).map((n) => zone.photos[n - 1]).filter((p): p is ZonePhoto => !!p))]
  const scene = stems(opts.scene ?? '')
  const rest = zone.photos
    .filter((p) => !chosen.includes(p))
    .map((p, i) => ({ p, i, score: viewScore(p, scene) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => x.p)
  return [...chosen, ...rest].slice(0, ZONE_REFS)
}

/** Откуда сняты референсы: «референс 1 снят от бара к входу…» — генератор поймёт, где что. */
export function refsText(photos: ZonePhoto[]): string {
  const lines = photos.map((p, i) => (p.view.trim() ? `референс ${i + 1} — ${p.view.trim()}` : '')).filter(Boolean)
  return lines.length ? `Откуда сняты фото помещения: ${lines.join('; ')}.` : ''
}
