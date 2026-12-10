/**
 * Каталог тем экрана меню и выбор того, что показать сейчас: тема экрана (или
 * праздник, если включены «Праздники сами»), её вид по расписанию (светлый/тёмный)
 * и готовый «образ» (Look) для страницы tv-menu.html.
 */
import { markHtml, logoSvg } from './brand.js'
import { BRANDS } from './brands.js'
import { activeHoliday, variantAt } from './calendar.js'
import { CLASSIC_THEMES } from './classic.js'
import { fontsOf, themeCss, themeFonts } from './css.js'
import { buildDeco } from './deco.js'
import { GENERAL } from './general.js'
import { HOLIDAY_THEMES } from './holidays.js'
import type { Appearance, HolidayWindow, Look, ThemeDef, ThemeGroup, Variant } from './types.js'

export type { Appearance, Look, Variant } from './types.js'
export { DEFAULT_DARK_FROM, DEFAULT_LIGHT_FROM, parseHm } from './calendar.js'

export const THEMES: readonly ThemeDef[] = [...CLASSIC_THEMES, ...GENERAL, ...HOLIDAY_THEMES]
  .map((t) => (t.brand || !BRANDS[t.key] ? t : { ...t, brand: BRANDS[t.key] }))

/** Темы, которые 2026-12-10 заменены клубными: экраны с ними показывают замену. */
const REPLACED: Record<string, string> = {
  aurora: 'city', ocean: 'don', tropics: 'sheriff', sakura: 'roles', bistro: 'masks',
  bauhaus: 'velvet', retro70: 'tournament', terminal: 'elbrus', kraft: 'hookah',
}

const BY_KEY = new Map(THEMES.map((t) => [t.key, t]))

export const THEME_KEYS = THEMES.map((t) => t.key) as [string, ...string[]]
export const DEFAULT_THEME = 'night'
export const APPEARANCES = ['dark', 'light', 'auto'] as const satisfies readonly Appearance[]

export const isThemeKey = (k: unknown): k is string => typeof k === 'string' && BY_KEY.has(k)
export const isVariant = (v: unknown): v is Variant => v === 'dark' || v === 'light'

const HOLIDAYS = THEMES.filter((t): t is ThemeDef & { holiday: { window: HolidayWindow; dates: string } } => !!t.holiday)
  .map((t) => ({ key: t.key, window: t.holiday.window }))

/** Праздник, который идёт сейчас (по клубному времени), или null. */
export function currentHoliday(now: Date): string | null {
  return activeHoliday(HOLIDAYS, now)?.key ?? null
}

const looks = new Map<string, Look>()

/** Готовый образ темы в нужном виде. Собирается один раз и живёт в памяти. */
export function lookFor(key: string, variant: Variant): Look {
  const id = `${key}:${variant}`
  const cached = looks.get(id)
  if (cached) return cached
  const def = BY_KEY.get(key) ?? BY_KEY.get(DEFAULT_THEME)!
  const fonts = fontsOf(themeFonts(def))
  let look: Look
  if (def.classicFonts) {
    look = { key: def.key, variant, cls: `t-${def.key} v-${variant}`, css: '', deco: '', ...fonts, logo: logoSvg(def, variant), mark: markHtml(def, variant) }
  } else {
    const parts = (def.deco ?? []).filter((p) => !p.v || p.v === variant)
    const deco = buildDeco(parts, def.palettes[variant].deco, id)
    look = {
      key: def.key, variant, cls: `t-gen v-${variant}`, css: themeCss(def, variant, deco.css), deco: deco.html, ...fonts,
      logo: logoSvg(def, variant), mark: markHtml(def, variant),
    }
  }
  looks.set(id, look)
  return look
}

export type ScreenLookSettings = {
  theme: string
  appearance?: string | null
  lightFrom?: string | null
  darkFrom?: string | null
  holidayAuto?: boolean | null
}

/** Предпросмотр из ссылки (?theme=&variant=) — перекрывает настройки экрана. */
export type LookOverride = { theme?: string | null; variant?: string | null }

/** Что показывать экрану сейчас. */
export function resolveLook(s: ScreenLookSettings, now: Date, override?: LookOverride): Look {
  const appearance: Appearance = s.appearance === 'light' || s.appearance === 'auto' ? s.appearance : 'dark'
  const stored = REPLACED[s.theme] ?? s.theme
  let key = isThemeKey(stored) ? stored : DEFAULT_THEME
  if (s.holidayAuto) key = currentHoliday(now) ?? key
  if (override && isThemeKey(override.theme)) key = override.theme
  const variant = override && isVariant(override.variant)
    ? override.variant
    : variantAt(appearance, s.lightFrom ?? null, s.darkFrom ?? null, now)
  return lookFor(key, variant)
}

export type ThemeSwatch = { bg: string; bg2: string; accent: string; title: string; ink: string; band: string; band2: string }

export type ThemeListItem = {
  key: string
  name: string
  note: string
  group: ThemeGroup
  native: Variant
  /** Даты праздника словами: «10–14 февраля». */
  dates: string | null
  swatch: Record<Variant, ThemeSwatch>
}

const swatchOf = (def: ThemeDef, v: Variant): ThemeSwatch => {
  const p = def.palettes[v]
  // У тем каталога первая ячейка ленты — фирменная фиолетовая.
  const band = !def.classicFonts && def.brand?.band !== false ? '#6a4ad6' : p.band[0]
  return { bg: p.bg, bg2: p.bg2, accent: p.accent, title: p.title, ink: p.ink, band, band2: p.band[1] }
}

/** Каталог для HUB (без CSS — только названия, группы, цвета для плашек). */
export function themeList(): ThemeListItem[] {
  return THEMES.map((t) => ({
    key: t.key,
    name: t.name,
    note: t.note,
    group: t.group,
    native: t.native,
    dates: t.holiday?.dates ?? null,
    swatch: { dark: swatchOf(t, 'dark'), light: swatchOf(t, 'light') },
  }))
}
