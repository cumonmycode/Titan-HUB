/**
 * CSS темы из каталога (класс .t-gen на <html>). Раскладка экрана общая: тема меняет
 * шрифты, цвета, знаки и декор, но НЕ вертикальные метрики (строка 1.2, заголовок
 * раздела 1.06em, поля) — на них построен расчёт страниц в tv-menu.html.
 * Без CSS-переменных: плееры со старым WebView их не знают, поэтому цвета подставлены.
 */
import { SHAPES, dataUri } from './art.js'
import { rgba, wk } from './deco.js'
import { lighten } from './brand.js'
import type { Font, Palette, ThemeDef, ThemeStyle } from './types.js'

const LOGO_ASPECT = 368 / 339
/** Высота логотипа к размеру заголовка: чуть выше прописных букв «МЕНЮ». */
const LOGO_K = 0.9
const r2 = (x: number): number => Math.round(x * 100) / 100

/** Фирменный фиолетовый для текста: на тёмном фоне светлее, чтобы читался. */
const brandText = (p: Palette, light: boolean): string => (light ? p.brand : lighten(p.brand, 0.3))

/** Фиолетовая ячейка ленты: «Игровой вечер» в цвете клуба в любой теме. */
const BRAND_CELL = '#6a4ad6'
function brandCellCss(): string {
  return `.t-gen .cell.first{background:${BRAND_CELL};background:linear-gradient(160deg,#7c5af0 0%,#5a3cc4 100%)}` +
    `.t-gen .cell.first .head,.t-gen .cell.first .ico{color:#ece6ff}.t-gen .cell.first .nm{color:#ffffff}.t-gen .cell.first .pr{color:#ffffff}` +
    `.t-gen .cell.first .dt{border-bottom-color:rgba(255,255,255,.45)}`
}

const fam = (family: string): string => `'${family}',Inter,'Helvetica Neue',Arial,sans-serif`

function ruleCss(rule: ThemeStyle['rule'], c: string): string {
  switch (rule) {
    case 'double': return `height:.3em;background:transparent;border-top:.08em solid ${rgba(c, 0.85)};border-bottom:.08em solid ${rgba(c, 0.4)}`
    case 'dashed': return `height:0;background:transparent;border-top:.12em dashed ${rgba(c, 0.75)}`
    case 'dotted': return `height:0;background:transparent;border-top:.16em dotted ${rgba(c, 0.8)}`
    case 'thick': return `height:.24em;background:${c}`
    case 'fade': return `height:.12em;background:${c};background:linear-gradient(90deg,${c},${rgba(c, 0)})`
    default: return `height:.1em;background:${rgba(c, 0.6)}`
  }
}

function bandCss(band: ThemeStyle['band'], p: Palette, light: boolean): string {
  const shade = light ? 'rgba(40,30,20,.16)' : 'rgba(0,0,0,.4)'
  switch (band) {
    case 'square': return `border-radius:0;box-shadow:0 .5em 1.6em ${shade}`
    case 'pill': return `border-radius:1.4em;box-shadow:0 .6em 2em ${shade}`
    case 'outline': return `border-radius:.5em;box-shadow:0 0 0 .14em ${p.bandHead},0 .6em 2em ${shade}`
    case 'offset': return `border-radius:0;box-shadow:.45em .45em 0 ${p.ink}`
    case 'glow': return `border-radius:.8em;box-shadow:0 0 2.2em ${rgba(p.band[0], 0.55)}`
    default: return `border-radius:.8em;box-shadow:0 .6em 2em ${shade}`
  }
}

function markCss(mark: string, color: string): string {
  const draw = SHAPES[mark]
  if (!draw) return ''
  return `content:'';display:inline-block;width:.66em;height:.66em;margin:0 .42em .06em 0;vertical-align:baseline;` +
    `background:${dataUri(draw(color))} no-repeat center;${wk('background-size', 'contain')}`
}

/** CSS темы в одном виде. decoCss — CSS декора (узоры, анимации), собранный отдельно. */
export function themeCss(def: ThemeDef, variant: 'dark' | 'light', decoCss: string): string {
  const s = def.style
  if (!s) return ''
  const p = def.palettes[variant]
  const light = variant === 'light'
  const t = s.title
  const h = s.head
  const titleShadow = t.effect === 'glow'
    ? `text-shadow:0 0 .25em ${rgba(p.accent, 0.55)},0 0 .7em ${rgba(p.accent, 0.3)};`
    : t.effect === 'shadow' ? `text-shadow:.05em .05em 0 ${rgba(p.accent, 0.9)};` : 'text-shadow:none;'
  const titleSkew = t.skew ? wk('transform', `skewX(${t.skew}deg)`) + wk('animation', 'none') : ''

  let css = `html.t-gen,.t-gen body{background:${p.bg}}` +
    `.t-gen .bg{background:${p.bg};background:linear-gradient(180deg,${p.bg} 0%,${p.bg2} 100%)}` +
    '.t-gen .blob,.t-gen .vignette{display:none}' +
    (p.glow ? `.t-gen #deco{background:radial-gradient(ellipse at 18% 0%,${rgba(p.glow, light ? 0.22 : 0.3)} 0%,${rgba(p.glow, 0)} 58%)}` : '') +
    `.t-gen .title{font-family:${fam(t.family)};font-weight:${t.weight};font-style:${t.italic ? 'italic' : 'normal'};font-size:${t.size ?? 7.4}em;` +
    `letter-spacing:${t.spacing ?? 0.01}em;text-transform:${t.upper === false ? 'none' : 'uppercase'};color:${p.title};${titleShadow}${titleSkew}}` +
    `.t-gen .club{font-family:${fam(h.family)};font-weight:${h.weight};color:${brandText(p, light)}}` +
    // Логотип Титана — высотой с прописные буквы заголовка.
    `.t-gen .logo{width:${r2((t.size ?? 7.4) * LOGO_K * LOGO_ASPECT)}em;height:${r2((t.size ?? 7.4) * LOGO_K)}em}` +
    `.t-gen .clock{font-family:${fam(h.family)};font-weight:${h.weight};color:${p.sub}}` +
    // Ореол цвета фона: часы и заголовки читаются поверх декора в углах.
    `.t-gen .clock,.t-gen .club,.t-gen .col .head-t{text-shadow:0 0 .25em ${rgba(p.bg, 0.95)},0 0 .7em ${rgba(p.bg, 0.8)}}` +
    `.t-gen .head{font-family:${fam(h.family)};font-weight:${h.weight};font-style:${h.italic ? 'italic' : 'normal'};` +
    `text-transform:${h.upper ? 'uppercase' : 'none'};letter-spacing:${h.spacing ?? 0}em;color:${p.head}}` +
    `.t-gen .rule{margin-left:.65em;${ruleCss(s.rule, p.accent)}}` +
    `.t-gen .nm{color:${p.ink}}.t-gen .dt{border-bottom-color:${rgba(p.ink, 0.32)}}.t-gen .pr{color:${p.price}}` +
    `.t-gen .band{${bandCss(s.band, p, light)}}` +
    `.t-gen .cell{background:${p.band[1]}}.t-gen .cell.first{background:${p.band[0]}}` +
    `.t-gen .cell+.cell{box-shadow:inset .1em 0 0 ${rgba(p.bandInk, 0.28)}}` +
    `.t-gen .cell .head{color:${p.bandHead}}.t-gen .cell .nm{color:${p.bandInk}}.t-gen .cell .pr{color:${p.bandPrice}}` +
    `.t-gen .cell .dt{border-bottom-color:${rgba(p.bandInk, 0.45)}}.t-gen .cell .ico{color:${p.bandHead}}` +
    `.t-gen .cell .rule{${ruleCss(s.rule, p.bandHead)}}` +
    `.t-gen .seg{background:${rgba(p.ink, 0.16)}}.t-gen .seg-fill{background:${brandText(p, light)}}` +
    `.t-gen .empty{color:${rgba(p.ink, 0.65)}}.t-gen .ad-img{background:${p.bg}}` +
    (light ? `.t-gen .sheen{background:linear-gradient(105deg,rgba(255,255,255,0) 38%,rgba(255,255,255,.28) 50%,rgba(255,255,255,0) 62%)}` : '')

  const brandCell = def.brand?.band !== false
  if (brandCell) css += brandCellCss() + `.t-gen .cell.first .rule{${ruleCss(s.rule, '#ece6ff')}}`
  if (s.mark && SHAPES[s.mark]) {
    css += `.t-gen .ico{display:none}.t-gen .head-t:before{${markCss(s.mark, p.accent)}}.t-gen .cell .head-t:before{${markCss(s.mark, p.bandHead)}}`
    if (brandCell) css += `.t-gen .cell.first .head-t:before{${markCss(s.mark, '#ece6ff')}}`
  } else {
    css += `.t-gen .ico{color:${p.accent}}`
  }
  if (s.body) {
    css += `.t-gen .nm,.t-gen .pr{font-family:${fam(s.body.family)}}.t-gen .nm,.t-gen .cell .nm{font-weight:${s.body.nm}}.t-gen .pr{font-weight:${s.body.pr}}`
  }
  return css + decoCss
}

/** Шрифты темы: параметр family= для Google Fonts и начертания, которых ждать. */
export function fontsOf(fonts: readonly Font[]): { fontCss: string | null; faces: string[] } {
  const byFamily = new Map<string, Set<string>>()
  for (const f of fonts) {
    if (f.family === 'Inter') continue
    const set = byFamily.get(f.family) ?? new Set<string>()
    set.add(`${f.italic ? 1 : 0},${f.weight}`)
    byFamily.set(f.family, set)
  }
  if (!byFamily.size) return { fontCss: null, faces: [] }
  const parts: string[] = []
  const faces: string[] = []
  for (const [family, set] of byFamily) {
    const list = [...set].sort()
    const italic = list.some((x) => x.startsWith('1,'))
    const spec = italic ? `ital,wght@${list.join(';')}` : `wght@${list.map((x) => x.slice(2)).join(';')}`
    parts.push(`${family.replace(/ /g, '+')}:${spec}`)
    for (const x of list) faces.push(`${x.startsWith('1,') ? 'italic ' : ''}${x.slice(2)} 100px "${family}"`)
  }
  return { fontCss: parts.join('&family='), faces }
}

/** Все шрифты, которые использует тема из каталога. */
export function themeFonts(def: ThemeDef): Font[] {
  if (def.classicFonts) return def.classicFonts
  const s = def.style
  if (!s) return []
  const out: Font[] = [s.title, s.head]
  if (s.body) out.push({ family: s.body.family, weight: s.body.nm }, { family: s.body.family, weight: s.body.pr })
  return out
}
