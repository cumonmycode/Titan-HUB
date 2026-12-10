/**
 * Календарь экрана меню: какой сейчас праздник и какой вид (светлый/тёмный) по
 * расписанию. Время — клубное (Москва), а не приставки: часы ТВ-приставок бывают
 * сбиты (см. Titan Menu 2.3.0), а сервер знает время точно.
 */
import type { Appearance, HolidayWindow, Variant } from './types.js'

export const CLUB_TZ = 'Europe/Moscow'

/** Дата и время в клубе: { y, m, d, minutes } — минуты от полуночи. */
export function clubClock(now: Date, tz = CLUB_TZ): { y: number; m: number; d: number; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now)
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0)
  return { y: get('year'), m: get('month'), d: get('day'), minutes: get('hour') * 60 + get('minute') }
}

/** Номер дня (UTC-полночь / сутки) — чтобы считать разницы дат без часовых поясов. */
const dayNo = (y: number, m: number, d: number): number => Math.floor(Date.UTC(y, m - 1, d) / 86_400_000)

/** Православная Пасха (юлианский расчёт + 13 дней, верно для 1900–2099). */
export function orthodoxEaster(y: number): { m: number; d: number } {
  const a = y % 4
  const b = y % 7
  const c = y % 19
  const d = (19 * c + 15) % 30
  const e = (2 * a + 4 * b - d + 34) % 7
  const month = Math.floor((d + e + 114) / 31)
  const day = ((d + e + 114) % 31) + 1
  const g = new Date(Date.UTC(y, month - 1, day + 13))
  return { m: g.getUTCMonth() + 1, d: g.getUTCDate() }
}

/** Последнее воскресенье ноября (День матери). */
function lastSundayOfNovember(y: number): number {
  const last = dayNo(y, 11, 30)
  const weekday = new Date(last * 86_400_000).getUTCDay()
  return last - weekday
}

const mmdd = (s: string): [number, number] => {
  const [m, d] = s.split('-').map(Number)
  return [m ?? 1, d ?? 1]
}

/** Промежутки праздника [с, по] в номерах дней, которые могут задевать этот год. */
export function windowRanges(w: HolidayWindow, y: number): Array<[number, number]> {
  if ('easter' in w) {
    const e = orthodoxEaster(y)
    const base = dayNo(y, e.m, e.d)
    return [[base + w.easter[0], base + w.easter[1]]]
  }
  if ('rule' in w) {
    const sun = lastSundayOfNovember(y)
    return [[sun - 2, sun]]
  }
  const [fm, fd] = mmdd(w.from)
  const [tm, td] = mmdd(w.to)
  if (fm * 100 + fd <= tm * 100 + td) return [[dayNo(y, fm, fd), dayNo(y, tm, td)]]
  // Через Новый год: хвост прошлого и начало этого.
  return [[dayNo(y - 1, fm, fd), dayNo(y, tm, td)], [dayNo(y, fm, fd), dayNo(y + 1, tm, td)]]
}

/**
 * Праздник на сегодня. Если идут сразу несколько — более короткий: он точнее
 * (Рождество 6–8 января важнее новогодних каникул вокруг него).
 */
export function activeHoliday<T extends { key: string; window: HolidayWindow }>(list: readonly T[], now: Date, tz = CLUB_TZ): T | null {
  const { y, m, d } = clubClock(now, tz)
  const today = dayNo(y, m, d)
  let best: T | null = null
  let bestLen = Infinity
  for (const h of list) {
    for (const [from, to] of windowRanges(h.window, y)) {
      if (today < from || today > to) continue
      const len = to - from
      if (len < bestLen) { best = h; bestLen = len }
    }
  }
  return best
}

/** 'ЧЧ:ММ' → минуты от полуночи; неверная строка → null. */
export function parseHm(s: string | null | undefined): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s ?? '')
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

export const DEFAULT_LIGHT_FROM = '10:00'
export const DEFAULT_DARK_FROM = '18:00'

/**
 * Вид экрана сейчас. auto — светлый с lightFrom до darkFrom (через полночь тоже работает),
 * иначе тёмный. Пустое или одинаковое расписание — тёмный (клуб вечерний).
 */
export function variantAt(appearance: Appearance, lightFrom: string | null, darkFrom: string | null, now: Date, tz = CLUB_TZ): Variant {
  if (appearance !== 'auto') return appearance
  const on = parseHm(lightFrom) ?? parseHm(DEFAULT_LIGHT_FROM)!
  const off = parseHm(darkFrom) ?? parseHm(DEFAULT_DARK_FROM)!
  if (on === off) return 'dark'
  const t = clubClock(now, tz).minutes
  const light = on < off ? t >= on && t < off : t >= on || t < off
  return light ? 'light' : 'dark'
}
