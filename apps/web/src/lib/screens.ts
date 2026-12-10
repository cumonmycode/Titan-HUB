/**
 * «Экраны» (Управление → Экраны): телевизоры клуба с приложением Titan Menu.
 * Типы ответов /api/screens*, подписи и загрузка картинок.
 *
 * У экрана — показ (по кругу меню и картинки на весь экран, у каждого своё время,
 * анимация и её скорость) и реклама в ленте меню (картинки и карточки с QR).
 */
import { uploadImage } from './upload'

export type Rotation = 0 | 90 | 270
export type Transition = 'fade' | 'slide' | 'zoom' | 'flip' | 'none'
export type Fit = 'contain' | 'cover'
export type Placement = 'show' | 'band'

/** Что в показе: есть ли меню и сколько картинок. */
/** Сводка активного показа: меню, картинки, ролики (kind 'page') и превью первого элемента без меню. */
export interface ShowSummary {
  menu: boolean
  images: number
  pages?: number
  poster?: string | null
}

export interface Screen {
  id: string
  name: string
  show: ShowSummary
  rotation: Rotation
  theme: string
  /** Вид темы: тёмный, светлый или по расписанию (светлый с lightFrom до darkFrom). */
  appearance?: Appearance
  lightFrom?: string
  darkFrom?: string
  /** В дни праздника экран сам показывает его тему. */
  holidayAuto?: boolean
  bandSec: number
  sortOrder: number
  paired: boolean
  online: boolean
  deviceModel: string | null
  appVersion: string | null
  deviceIp: string | null
  pairedAt: string | null
  lastSeenAt: string | null
  /** Что привязано: приставка Titan Menu или ТВ в кабинке с главным экраном Titan TV. */
  deviceApp: DeviceApp | null
  /** Что сейчас на ТВ в кабинке (пока он на связи). */
  deviceState: DeviceState | null
  /** ТВ в кабинке: реклама на главном экране и заставке, и чья лента (null — как на экране с меню). */
  adsEnabled: boolean
  adsScreenId: string | null
  /** Компьютер с Titan Screen: монитор для показа (null — первый не основной). */
  displayId?: string | null
}

/** Что привязано: приставка Titan Menu, ТВ кабинки (Titan TV) или компьютер с Windows (Titan Screen). */
export type DeviceApp = 'menu' | 'launcher' | 'desktop'

/** Монитор компьютера с Titan Screen. */
export interface ScreenDisplay {
  id: string
  label: string
  width: number
  height: number
  primary: boolean
}

export interface DeviceState {
  screen: 'home' | 'saver' | 'cinema' | 'app' | 'input'
  app?: string | null
  airplay?: { title: string; artist: string; client: string; playing: boolean } | null
  volume?: { level: number; max: number; muted: boolean } | null
  ha?: 'connected' | 'connecting' | 'offline' | 'auth_failed' | 'idle' | null
  /** Компьютер с Titan Screen: его мониторы и куда сейчас идёт показ. */
  displays?: ScreenDisplay[] | null
  output?: string | null
}

/** Пульт ТВ в кабинке (POST /screens/:id/command). */
export type ScreenCommand =
  | { action: 'home' }
  | { action: 'screensaver' }
  | { action: 'reset' }
  | { action: 'message'; text: string; seconds: number }
  | { action: 'volume'; percent: number }
  | { action: 'mute'; muted: boolean }
  | { action: 'identify' }

/** Элемент экрана: в показе — меню или картинка, в ленте — картинка или карточка. */
export interface ScreenSlide {
  id: string
  screenId: string
  placement: Placement
  /** page — анимированная сцена: linkUrl — её страница, imageUrl — статичный кадр. */
  kind: 'image' | 'card' | 'menu' | 'page'
  imageUrl: string | null
  title: string | null
  body: string | null
  linkUrl: string | null
  durationSec: number
  transition: Transition
  transitionMs: number
  fit: Fit
  isActive: boolean
  sortOrder: number
}

/** GET /screens/:id — экран, его показ и реклама ленты. */
export interface ScreenDetail {
  screen: Screen
  show: ScreenSlide[]
  slides: ScreenSlide[]
}

export const SCREENS_KEY = ['screens']
export const screenKey = (id: string) => ['screens', id]

function plural(n: number, forms: [string, string, string]): string {
  const m10 = n % 10, m100 = n % 100
  if (m10 === 1 && m100 !== 11) return forms[0]
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return forms[1]
  return forms[2]
}

/** «Меню», «Меню и 2 картинки», «Рекламный ролик», «5 картинок». */
export function showLabel(show: ShowSummary): string {
  const pages = show.pages ?? 0
  const parts = [
    show.menu ? 'Меню' : null,
    pages ? (pages === 1 ? (show.menu ? 'ролик' : 'Рекламный ролик') : `${pages} ${plural(pages, ['ролик', 'ролика', 'роликов'])}`) : null,
    show.images ? `${show.images} ${plural(show.images, ['картинка', 'картинки', 'картинок'])}` : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' и ') : 'Меню'
}

/** Что это за ТВ: в кабинке, с меню или с рекламой (показ без меню — ролик и картинки). */
export function screenRole(s: Pick<Screen, 'deviceApp' | 'show'>): string {
  if (s.deviceApp === 'launcher') return 'ТВ в кабинке'
  return s.show.menu ? 'ТВ с меню' : 'ТВ с рекламой'
}

export const ROTATIONS: { key: Rotation; label: string; short: string }[] = [
  { key: 0, label: 'Горизонтально', short: 'Горизонтально' },
  { key: 90, label: 'Вертикально, поворот по часовой', short: 'Вертикально ↻' },
  { key: 270, label: 'Вертикально, поворот против часовой', short: 'Вертикально ↺' },
]

export const TRANSITIONS: { key: Transition; label: string }[] = [
  { key: 'fade', label: 'Растворение' },
  { key: 'slide', label: 'Сдвиг' },
  { key: 'zoom', label: 'Приближение' },
  { key: 'flip', label: 'Переворот' },
  { key: 'none', label: 'Без анимации' },
]

export const FITS: { key: Fit; label: string }[] = [
  { key: 'contain', label: 'Целиком' },
  { key: 'cover', label: 'Во весь экран' },
]

export type Appearance = 'dark' | 'light' | 'auto'
export type ThemeVariant = 'dark' | 'light'
export type ThemeGroup = 'classic' | 'general' | 'holiday'

/** Плашка темы для выбора: цвета её вида. */
export interface ThemeSwatch { bg: string; bg2: string; accent: string; title: string; ink: string; band: string; band2: string }

/** Тема экрана меню из каталога сервера (GET /screens/themes). */
export interface ScreenTheme {
  key: string
  name: string
  note: string
  group: ThemeGroup
  /** Вид, в котором тема задумана. */
  native: ThemeVariant
  /** Даты праздника словами, для праздничных тем. */
  dates: string | null
  swatch: Record<ThemeVariant, ThemeSwatch>
}

export const THEME_GROUPS: { key: ThemeGroup; label: string }[] = [
  { key: 'classic', label: 'Классические' },
  { key: 'general', label: 'Общие' },
  { key: 'holiday', label: 'Праздники' },
]

export const APPEARANCES: { key: Appearance; label: string }[] = [
  { key: 'dark', label: 'Тёмная' },
  { key: 'light', label: 'Светлая' },
  { key: 'auto', label: 'По расписанию' },
]

/** Какой вид сейчас на экране при таком расписании (по часам устройства — для миниатюр). */
export function variantNow(appearance: Appearance | undefined, lightFrom = '10:00', darkFrom = '18:00', now = new Date()): ThemeVariant {
  if (appearance === 'light' || appearance === 'dark') return appearance
  if (appearance !== 'auto') return 'dark'
  const min = (s: string) => { const [h, m] = s.split(':').map(Number); return (h ?? 0) * 60 + (m ?? 0) }
  const on = min(lightFrom), off = min(darkFrom), t = now.getHours() * 60 + now.getMinutes()
  if (on === off) return 'dark'
  return (on < off ? t >= on && t < off : t >= on || t < off) ? 'light' : 'dark'
}

/** Скорость анимации входа элемента показа. */
export const SPEEDS: { ms: number; label: string }[] = [
  { ms: 500, label: 'Быстро' },
  { ms: 900, label: 'Обычно' },
  { ms: 1600, label: 'Медленно' },
]

export const SLIDE_DURATIONS = [5, 8, 10, 15, 20, 30, 45, 60]
export const MENU_DURATIONS = [15, 20, 30, 45, 60, 90, 120, 180, 300]
export const BAND_DURATIONS = [10, 15, 20, 30, 45, 60]

/** Список вариантов с текущим значением, даже если его нет среди стандартных. */
export function withCurrent(options: number[], current: number): number[] {
  return options.includes(current) ? options : [...options, current].sort((a, b) => a - b)
}

/** «45 с», «2 мин», «1,5 мин». */
export function durationLabel(sec: number): string {
  if (sec < 60) return `${sec} с`
  const min = sec / 60
  return `${Number.isInteger(min) ? min : min.toFixed(1).replace('.', ',')} мин`
}

/** «В сети» / «Был 5 мин назад» / «Не подключён». */
export function deviceStatus(s: Pick<Screen, 'paired' | 'online' | 'lastSeenAt'>): { label: string; color: string } {
  if (!s.paired) return { label: 'ТВ не подключён', color: 'var(--on-surface-variant)' }
  if (s.online) return { label: 'В сети', color: '#22C55E' }
  if (!s.lastSeenAt) return { label: 'Не в сети', color: '#F59E0B' }
  const min = Math.max(1, Math.round((Date.now() - new Date(s.lastSeenAt).getTime()) / 60_000))
  const ago = min < 60 ? `${min} мин` : min < 48 * 60 ? `${Math.round(min / 60)} ч` : `${Math.round(min / 1440)} дн`
  return { label: `Не в сети · был ${ago} назад`, color: '#F59E0B' }
}

/** «Монитор 2 · 1920×1080», у основного — «основной». */
export function displayLabel(d: ScreenDisplay, index: number): string {
  const name = d.label?.trim() || `Монитор ${index + 1}`
  return `${index + 1}. ${name} · ${d.width}×${d.height}${d.primary ? ' · основной' : ''}`
}

/** Загрузка картинки показа — общий загрузчик (сжатие до 1920/1080 px, JPEG < 900 КБ). */
export const uploadScreenImage = uploadImage

/** «Главный экран», «Заставка», «YouTube», «HDMI 1». */
export function nowOnScreen(state: DeviceState): string {
  switch (state.screen) {
    case 'home': return 'Главный экран'
    case 'saver': return 'Заставка'
    case 'cinema': return 'Кинозал'
    case 'input': return state.app || 'Вход HDMI'
    case 'app': return state.app || 'Другое приложение'
  }
}

/** Громкость в процентах, как её двигает пульт HUB. */
export const volumePercent = (v: NonNullable<DeviceState['volume']>) => Math.round((v.level / Math.max(1, v.max)) * 100)

export const HA_STATE: Record<NonNullable<DeviceState['ha']>, { label: string; color: string }> = {
  connected: { label: 'Свет и климат на связи', color: '#22C55E' },
  connecting: { label: 'Свет и климат подключается', color: '#F59E0B' },
  offline: { label: 'Нет связи с Home Assistant', color: '#F87171' },
  auth_failed: { label: 'Home Assistant не принял токен', color: '#F87171' },
  idle: { label: 'Свет и климат не настроены', color: 'var(--on-surface-variant)' },
}

/** Частые сообщения гостям: одно нажатие вместо набора на телефоне; label — подпись кнопки. */
export const MESSAGE_PRESETS: { label: string; text: string }[] = [
  { label: '10 минут до конца', text: 'Через 10 минут время кабинки закончится. Продлить — у администратора' },
  { label: 'Заказ готов', text: 'Ваш заказ готов' },
  { label: 'Администратор идёт', text: 'Администратор скоро подойдёт' },
]

export const MESSAGE_SECONDS = [10, 20, 30, 60]
