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

const santaFor = (pairs: ReadonlyMap<string, string>, recipient: string): string | undefined =>
  [...pairs].find(([, to]) => to === recipient)?.[0]

/**
 * Отдать Санте другого подопечного. Обычно двое Сант просто меняются. Если нового подопечного
 * уже одаривает прежний (A→X→Y→Z), обмен замкнул бы X на себя — тогда X и Y меняются местами
 * в цепочке: A→Y→X→Z.
 */
export function reassign(pairs: ReadonlyMap<string, string>, santa: string, recipient: string): Map<string, string> {
  const previous = pairs.get(santa)
  const other = santaFor(pairs, recipient)
  if (!previous || !other || santa === recipient) throw new Error('Такую пару составить нельзя')
  if (previous === recipient) return new Map(pairs)
  const changes: [string, string][] = other === previous
    ? [[santa, recipient], [recipient, previous], [previous, pairs.get(recipient)!]]
    : [[santa, recipient], [other, previous]]
  return new Map([...pairs, ...changes])
}

/** Участник выбыл: его Санта получает его подопечного. */
export function dropFromPairs(pairs: ReadonlyMap<string, string>, gone: string): Map<string, string> {
  const santa = santaFor(pairs, gone)
  const recipient = pairs.get(gone)
  const rest = new Map([...pairs].filter(([from]) => from !== gone))
  if (!santa || !recipient) return rest
  if (santa !== recipient) return rest.set(santa, recipient)
  // Дарили друг другу: оставшегося вставляем в любую другую пару.
  const [from, to] = [...rest].find(([key]) => key !== santa)!
  return rest.set(from, santa).set(santa, to)
}

/** У каких Сант сменился подопечный. */
export const changedSantas = (before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>): string[] =>
  [...after].filter(([from, to]) => before.get(from) !== to).map(([from]) => from)
