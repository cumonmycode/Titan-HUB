/**
 * Темы экрана меню (Titan Menu, public/tv-menu.html).
 *
 * Классические темы (7 первых) нарисованы вручную в CSS страницы. Остальные описаны
 * здесь данными — шрифты, палитры светлого и тёмного вида, декор — и сервер собирает
 * из них готовый CSS и HTML декора, а страница экрана только вставляет их. Так страница
 * остаётся на консервативном ES5 без CSS-переменных (старые WebView плееров), а новая
 * тема — это запись в каталоге, без правки страницы.
 */

export type Variant = 'dark' | 'light'
export type Appearance = 'dark' | 'light' | 'auto'
export type ThemeGroup = 'classic' | 'general' | 'holiday'

export type Font = { family: string; weight: number; italic?: boolean }

/** Цвета одного вида темы. Все — #rrggbb (из них собираются полупрозрачные оттенки). */
export type Palette = {
  /** Фон: вертикальный градиент bg → bg2. */
  bg: string
  bg2: string
  /** Мягкое пятно света вверху (null — без него). */
  glow: string | null
  title: string
  /** Название клуба и часы. */
  sub: string
  /** Заголовки разделов. */
  head: string
  /** Названия позиций. */
  ink: string
  price: string
  /** Черта у заголовка, знак раздела, полоска страниц. */
  accent: string
  /** Лента тарифов внизу: первая и вторая половины, текст на них. */
  band: [string, string]
  bandInk: string
  bandHead: string
  bandPrice: string
  /** Цвета декора по порядку (снег, сердца, фигуры…). */
  deco: string[]
  /** Фирменный фиолетовый Титана в этом виде: логотип, название клуба, полоска страниц. */
  brand: string
}

/**
 * Цвет в оформлении логотипа: #rrggbb или ссылка на палитру вида — '$brand', '$accent',
 * '$title', '$ink', '$head', '$price', '$bg', '$band0', '$band1', '$d0'…'$d5' (цвета декора).
 */
export type Tone = string

/** Заливка крылатой «Т» Титана. */
export type LogoFill =
  | { k: 'solid'; c?: Tone }
  /** Сверху вниз. */
  | { k: 'grad'; c: [Tone, Tone] }
  /** Каждая часть своим цветом: верхнее крыло, нижнее крыло, буква. */
  | { k: 'parts'; c: [Tone, Tone, Tone] }
  | { k: 'outline'; c?: Tone; w?: number }
  /** Неоновая трубка: ореол, цветная линия и белая сердцевина. */
  | { k: 'neon'; c?: Tone }
  /** Золотая фольга. */
  | { k: 'foil' }
  | { k: 'pattern'; name: 'checker' | 'stripes' | 'dots' | 'ribbon'; c: [Tone, Tone] }

/**
 * Вещица на логотипе: картинка из PROPS или форма из SHAPES в координатах логотипа
 * (368 × 339, буква — x 136…368). back — за буквой (лучи, нимб).
 */
export type LogoDress = { prop: string; x: number; y: number; w: number; rot?: number; flip?: boolean; back?: boolean; colors?: Tone[]; opacity?: number; sit?: boolean }

/** Титан в теме: логотип в шапке (одетый по теме) и большая «Т» за меню. */
export type Brand = {
  fill?: LogoFill
  dress?: LogoDress[]
  /** Большая «Т» за меню: заливкой, контуром, той же заливкой, что у логотипа, или без неё. */
  mark?: 'fill' | 'outline' | 'logo' | 'none'
  /** Насколько видна большая «Т» (по умолчанию 0,06 в тёмном виде и 0,07 в светлом). */
  markOpacity?: number
  /** Первая ячейка ленты тарифов в фирменном фиолетовом (по умолчанию да). */
  band?: boolean
}

export type RuleStyle = 'line' | 'double' | 'dashed' | 'dotted' | 'thick' | 'fade'
export type BandStyle = 'round' | 'square' | 'pill' | 'outline' | 'offset' | 'glow'

export type ThemeStyle = {
  title: Font & { size?: number; upper?: boolean; spacing?: number; effect?: 'glow' | 'shadow' | 'none'; skew?: number }
  head: Font & { upper?: boolean; spacing?: number }
  /** Позиции и цены; по умолчанию Inter, как в классических темах. */
  body?: { family: string; nm: number; pr: number }
  /** Знак перед названием раздела вместо иконки категории (форма из SHAPES). */
  mark?: string
  rule?: RuleStyle
  band?: BandStyle
}

/** Части декора. Размеры — в em экрана (1em = 1% меньшей стороны). */
/** v — часть только для одного вида (гирлянда ночью, навес днём). */
export type DecoPart = { v?: Variant } & (
  /** Фоновый узор: плитка SVG по всему экрану. */
  | { k: 'pattern'; name: string; size: number; opacity: number; color?: number }
  /** Пятно света. x, y — в % экрана; size — в em. */
  | { k: 'glow'; x: number; y: number; size: number; color: number; alpha?: number }
  /** Частицы: падают, всплывают, плавают на месте или мерцают. */
  | {
    k: 'particles'; shape: string; n: number; colors: number[]; size: [number, number]
    motion: 'fall' | 'drop' | 'rise' | 'float' | 'twinkle'; opacity?: number; dur?: [number, number]
  }
  /**
   * Картинка декора. at — угол экрана (x, y — отступ от него в em, отрицательный —
   * за край; h задан — картинка растягивается по нему) или «на ленте»: band-l / band-c / band-r выглядывают из-за верхнего
   * края ленты тарифов (x — сдвиг вдоль ленты в долях её ширины, y — какая доля
   * высоты видна над лентой).
   */
  | {
    k: 'prop'; name: string; at: 'tl' | 'tr' | 'bl' | 'br' | 'band-l' | 'band-c' | 'band-r'
    x: number; y: number; w: number; h?: number; rot?: number; opacity?: number
    /** Цвета картинки — номера в палитре декора (по умолчанию вся палитра по порядку). */
    colors?: number[]
    anim?: 'sway' | 'spin' | 'bob' | 'pulse' | 'blink' | 'drift' | 'burst'; dur?: number; flip?: boolean
  }
)

export type HolidayWindow =
  /** Даты 'MM-DD' включительно; через Новый год — from > to. */
  | { from: string; to: string }
  /** Дни от православной Пасхи. */
  | { easter: [number, number] }
  /** Особое правило: последнее воскресенье ноября и два дня перед ним. */
  | { rule: 'mother' }

export type ThemeDef = {
  key: string
  name: string
  note: string
  group: ThemeGroup
  /** Вид, в котором тема задумана (у классических — тот, что нарисован первым). */
  native: Variant
  style?: ThemeStyle
  deco?: DecoPart[]
  palettes: Record<Variant, Palette>
  /** Даты праздника — для автоматической смены темы. */
  holiday?: { window: HolidayWindow; dates: string }
  /** Классическая тема: её CSS и декор нарисованы в странице экрана, здесь — шрифты. */
  classicFonts?: Font[]
  /** Логотип Титана и большая «Т» за меню (есть у каждой темы). */
  brand?: Brand
}

/** Что отдаётся странице экрана: всё, чтобы нарисовать тему, без каталога. */
export type Look = {
  key: string
  variant: Variant
  /** Классы <html>: 't-night v-light' или 't-gen v-dark'. */
  cls: string
  /** CSS темы (у классических — пусто, их CSS в странице). */
  css: string
  /** HTML декора (у классических — рисует страница). */
  deco: string
  /** Параметр family= для Google Fonts, null — только Inter. */
  fontCss: string | null
  /** Начертания, которых ждать перед показом: '700 100px "Lobster"'. */
  faces: string[]
  /** SVG логотипа Титана для шапки, одетого по теме. */
  logo: string
  /** HTML большой «Т» за меню (кладётся в слой декора поверх остального декора темы). */
  mark: string
}
