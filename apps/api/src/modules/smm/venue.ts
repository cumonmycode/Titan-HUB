/**
 * Старые залы клуба — помещения, которых больше нет (как выглядели — пишет владелец в
 * базе знаний, раздел old_venues). Сцены в них Tai не рисует. Фото оттуда остаются в
 * архиве ради людей: по мотивам такого фото можно взять людей, но место всегда — наш
 * нынешний зал.
 *
 * Tai смотрит превью архива пачками и отмечает old_venue; новые фото проверяются по мере
 * появления (venue_checked = false). Старые залы не описаны — проверки нет.
 */
import { sql, type Database } from '@titan/database'
import { z } from 'zod'
import { chatJson, type ChatPart } from './ai.js'
import { rows } from './db.js'
import { clubLayout, oldVenues } from './knowledge.js'
import { photoUrl } from './library.js'
import { SmmError } from './types.js'

const BATCH = 8
const PER_RUN = 48

const VenueSchema = z.object({
  items: z.array(z.object({ n: z.number().int(), old: z.boolean() })),
})

function venuePrompt(old: string, layout: string): string {
  return [
    `Старые залы клуба, которых больше нет: ${old}`,
    layout ? `Нынешний клуб (это НЕ старый зал): ${layout}` : '',
    'Отель, конференц-зал, улица, горы, сцена, студия на нейтральном фоне — тоже НЕ старый зал. Одежда, волосы или мебель того же цвета сами по себе не делают зал старым — смотри на стены и фон.',
  ].filter(Boolean).join('\n')
}

async function previewPart(id: string): Promise<ChatPart | null> {
  try {
    const res = await fetch(photoUrl(id, 384), { signal: AbortSignal.timeout(20_000) })
    if (!res.ok) return null
    return { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}` } }
  } catch {
    return null
  }
}

/** Проверить ещё не проверенные фото архива. Возвращает, сколько отмечено. */
export async function classifyVenues(db: Database, limit = PER_RUN): Promise<number> {
  const [old, layout] = await Promise.all([oldVenues(db), clubLayout(db)])
  if (!old) return 0
  const pending = rows<{ drive_id: string }>(await db.execute(sql`
    SELECT drive_id FROM smm_library WHERE kind = 'photo' AND NOT venue_checked ORDER BY seen_at DESC LIMIT ${limit}
  `))
  let checked = 0
  for (let i = 0; i < pending.length; i += BATCH) {
    const batch = pending.slice(i, i + BATCH)
    const parts = await Promise.all(batch.map((p) => previewPart(p.drive_id)))
    const content: ChatPart[] = [{ type: 'text', text: `${venuePrompt(old, layout)}\n\nДля каждого фото ответь: снято ли оно в одном из старых залов. Ответ — JSON: {"items": [{"n": номер фото, "old": true|false}]}` }]
    batch.forEach((_, k) => {
      const part = parts[k]
      if (part) content.push({ type: 'text', text: `Фото ${k + 1}:` }, part)
    })
    if (content.length === 1) continue
    try {
      const r = await chatJson(db, { kind: 'vision', note: 'старый зал в архиве', maxTokens: 600, temperature: 0, schema: VenueSchema, system: 'Ты сортируешь фото по месту съёмки. Только то, что видно. Ответ — один JSON.', user: content })
      for (const item of r.items) {
        const photo = batch[item.n - 1]
        if (!photo || !parts[item.n - 1]) continue
        await db.execute(sql`UPDATE smm_library SET old_venue = ${item.old}, venue_checked = true WHERE drive_id = ${photo.drive_id}`)
        checked += 1
      }
    } catch (error) {
      console.warn('[smm] старый зал в архиве', error instanceof Error ? error.message : error)
      // Кончились деньги — дальше без толку; кривой ответ на одной пачке — идём к следующей.
      if (error instanceof SmmError && error.status === 402) break
    }
  }
  return checked
}
