/** Чистая логика Тайного Санты: фраза-активатор, даты и сама жеребьёвка. */
import { randomInt } from 'node:crypto'

/** Меньше трёх — и так понятно, кто чей Санта. */
export const MIN_PLAYERS = 3
export const MIN_PRICE = 2000

const MSK_MS = 3 * 3600_000
const DRAW_MONTH = 11 // декабрь (с нуля)
const DRAW_DAY = 11
const DRAW_HOUR_MSK = 12
const LATE_START_DAYS = 5

/** «Тайный санта» отдельным сообщением (знаки, эмодзи и «Тай, …» не мешают). */
export function isSantaPhrase(text: string | undefined): boolean {
  const words = (text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  return /^((тай|tai) )?тайн(ый санта|ого санту)$/.test(words)
}

/** Полдень по Москве через days дней. */
export function nextNoon(now: Date, days: number): Date {
  const msk = new Date(now.getTime() + MSK_MS)
  return new Date(Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth(), msk.getUTCDate() + days, DRAW_HOUR_MSK) - MSK_MS)
}

/** 11 декабря в полдень по Москве; если уже прошло — через несколько дней. */
export function nextDrawAt(now: Date): Date {
  const year = new Date(now.getTime() + MSK_MS).getUTCFullYear()
  const planned = new Date(Date.UTC(year, DRAW_MONTH, DRAW_DAY, DRAW_HOUR_MSK) - MSK_MS)
  return planned > now ? planned : nextNoon(now, LATE_START_DAYS)
}

/**
 * Даритель → подопечный. Случайная перестановка (Фишер — Йетс на crypto), замкнутая в
 * один круг: никто не дарит себе и никто не обменивается подарками взаимно.
 */
export function drawCycle(ids: readonly string[]): Map<string, string> {
  if (ids.length < MIN_PLAYERS || new Set(ids).size !== ids.length) throw new Error('Для жеребьёвки нужно минимум три разных участника')
  const order = [...ids]
  for (let i = order.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[order[i], order[j]] = [order[j]!, order[i]!]
  }
  return new Map(order.map((id, i) => [id, order[(i + 1) % order.length]!]))
}
