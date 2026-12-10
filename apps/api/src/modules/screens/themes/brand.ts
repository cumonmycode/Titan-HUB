/**
 * Титан в каждой теме: крылатая «Т» клуба в шапке экрана — одетая по теме (шапка Деда
 * Мороза, корона, георгиевская лента…) — и большая «Т» за меню. Логотип рисуется из
 * контура (как TitanLogo в apps/tv-launcher), поэтому чёткий на любом экране; цвета —
 * из палитры вида темы, по умолчанию фирменный фиолетовый.
 */
import { PROPS, SHAPES } from './art.js'
import { TITAN_PROPS } from './titan-art.js'
import type { Brand, LogoDress, LogoFill, Palette, ThemeDef, Tone, Variant } from './types.js'

/** Логотип 368 × 339: два крыла слева и буква. */
export const LOGO_W = 368
export const LOGO_H = 339
const WING_1 = 'M0 0H186L163 37H24Z'
const WING_2 = 'M36 58H150L126 95H60Z'
const LETTER = 'M210 0H368L305 95H230V339L136 275V114Z'
const ALL = WING_1 + WING_2 + LETTER

const DEFAULT_BRAND: Brand = { mark: 'fill' }

/** Фиолетовый, разбавленный белым: на тёмном фоне логотип светлее и читается. */
export function lighten(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16)
  const mix = (v: number) => Math.round(v + (255 - v) * k)
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => mix(v).toString(16).padStart(2, '0')).join('')}`
}

/** Цвет из палитры по ссылке ('$brand', '$d1'…) или сам цвет. */
export function tone(t: Tone | undefined, p: Palette): string {
  if (!t) return p.brand
  if (!t.startsWith('$')) return t
  const k = t.slice(1)
  if (k === 'brandHi') return lighten(p.brand, 0.42)
  if (k === 'white') return '#ffffff'
  if (k === 'band0') return p.band[0]
  if (k === 'band1') return p.band[1]
  const d = /^d(\d)$/.exec(k)
  if (d) return p.deco[Number(d[1]) % p.deco.length] ?? p.brand
  const named: Record<string, string> = { brand: p.brand, accent: p.accent, title: p.title, ink: p.ink, head: p.head, price: p.price, bg: p.bg, bg2: p.bg2, sub: p.sub }
  return named[k] ?? p.brand
}

function patternDefs(id: string, name: string, a: string, b: string): string {
  const body: Record<string, string> = {
    checker: `<pattern id="${id}" patternUnits="userSpaceOnUse" width="46" height="46"><rect width="46" height="46" fill="${a}"/><rect width="23" height="23" fill="${b}"/><rect x="23" y="23" width="23" height="23" fill="${b}"/></pattern>`,
    stripes: `<pattern id="${id}" patternUnits="userSpaceOnUse" width="40" height="40" patternTransform="rotate(45)"><rect width="40" height="40" fill="${a}"/><rect width="20" height="40" fill="${b}"/></pattern>`,
    dots: `<pattern id="${id}" patternUnits="userSpaceOnUse" width="34" height="34"><rect width="34" height="34" fill="${a}"/><circle cx="17" cy="17" r="8" fill="${b}"/></pattern>`,
    // Георгиевская лента: три чёрные полосы и две оранжевые.
    ribbon: `<pattern id="${id}" patternUnits="userSpaceOnUse" width="70" height="70" patternTransform="rotate(-35)"><rect width="70" height="70" fill="${a}"/>` +
      `<rect y="7" width="70" height="12" fill="${b}"/><rect y="29" width="70" height="12" fill="${b}"/><rect y="51" width="70" height="12" fill="${b}"/></pattern>`,
  }
  return body[name] ?? ''
}

/** Буква, залитая по теме. id — приставка для градиентов (у логотипа и большой «Т» свои). */
function letter(fill: LogoFill, p: Palette, id: string): { defs: string; body: string } {
  switch (fill.k) {
    case 'grad':
      return {
        defs: `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tone(fill.c[0], p)}"/><stop offset="1" stop-color="${tone(fill.c[1], p)}"/></linearGradient>`,
        body: `<path d="${ALL}" fill="url(#${id})"/>`,
      }
    case 'parts':
      return { defs: '', body: [WING_1, WING_2, LETTER].map((d, i) => `<path d="${d}" fill="${tone(fill.c[i], p)}"/>`).join('') }
    case 'outline':
      return { defs: '', body: `<path d="${ALL}" fill="none" stroke="${tone(fill.c, p)}" stroke-width="${fill.w ?? 16}" stroke-linejoin="round"/>` }
    case 'neon': {
      const c = tone(fill.c, p)
      return {
        defs: '',
        body: `<g fill="none" stroke-linejoin="round"><path d="${ALL}" stroke="${c}" stroke-opacity=".18" stroke-width="46"/>` +
          `<path d="${ALL}" stroke="${c}" stroke-opacity=".4" stroke-width="26"/><path d="${ALL}" stroke="${c}" stroke-width="13"/>` +
          `<path d="${ALL}" stroke="#ffffff" stroke-opacity=".9" stroke-width="4"/></g>`,
      }
    }
    case 'foil':
      return {
        defs: `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff1b8"/><stop offset=".34" stop-color="#e0b54a"/>` +
          `<stop offset=".62" stop-color="#8f6a1c"/><stop offset="1" stop-color="#f0cf72"/></linearGradient>`,
        body: `<path d="${ALL}" fill="url(#${id})"/>`,
      }
    case 'pattern':
      return { defs: patternDefs(id, fill.name, tone(fill.c[0], p), tone(fill.c[1], p)), body: `<path d="${ALL}" fill="url(#${id})"/>` }
    default:
      return { defs: '', body: `<path d="${ALL}" fill="${tone(fill.c, p)}"/>` }
  }
}

/** viewBox картинки → [x, y, w, h]. */
function viewBoxOf(s: string): [number, number, number, number] {
  const m = /viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/.exec(s)
  return m ? [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])] : [0, 0, 24, 24]
}

/** Картинка вещицы: свои рисунки Титана, картинки декора или формы частиц. */
function drawProp(name: string, colors: string[]): string | null {
  const own = TITAN_PROPS[name]
  if (own) return own(colors)
  const prop = PROPS[name]
  if (prop) return prop(colors)
  const shape = SHAPES[name]
  return shape ? shape(colors[0] ?? '#ffffff') : null
}

const r1 = (x: number): string => (Math.round(x * 10) / 10).toString()

function dressSvg(d: LogoDress, p: Palette): string {
  const colors = (d.colors ?? ['$d0', '$d1', '$d2', '$d3']).map((c) => tone(c, p))
  const img = drawProp(d.prop, colors)
  if (!img) return ''
  const [, , vw, vh] = viewBoxOf(img)
  const h = (d.w * vh) / vw
  const y = d.sit ? d.y - h : d.y
  const nested = img.replace('<svg ', `<svg x="${r1(d.x)}" y="${r1(y)}" width="${r1(d.w)}" height="${r1(h)}" overflow="visible" `)
  const tf: string[] = []
  if (d.rot) tf.push(`rotate(${d.rot} ${r1(d.x + d.w / 2)} ${r1(y + h / 2)})`)
  if (d.flip) tf.push(`matrix(-1 0 0 1 ${r1(2 * d.x + d.w)} 0)`)
  const attrs = (tf.length ? ` transform="${tf.join(' ')}"` : '') + (d.opacity !== undefined ? ` opacity="${d.opacity}"` : '')
  return attrs ? `<g${attrs}>${nested}</g>` : nested
}

const brandOf = (def: ThemeDef): Brand => ({ ...DEFAULT_BRAND, ...def.brand })

/** SVG логотипа для шапки: буква в заливке темы и её вещицы (за буквой и перед ней). */
export function logoSvg(def: ThemeDef, variant: Variant): string {
  const p = def.palettes[variant]
  const b = brandOf(def)
  const fill: LogoFill = b.fill ?? (variant === 'dark' ? { k: 'grad', c: ['$brandHi', '$brand'] } : { k: 'solid' })
  const { defs, body } = letter(fill, p, 'tlg')
  const dress = b.dress ?? []
  const back = dress.filter((d) => d.back).map((d) => dressSvg(d, p)).join('')
  const front = dress.filter((d) => !d.back).map((d) => dressSvg(d, p)).join('')
  return `<svg viewBox="0 0 ${LOGO_W} ${LOGO_H}" xmlns="http://www.w3.org/2000/svg" overflow="visible">` +
    (defs ? `<defs>${defs}</defs>` : '') + back + body + front + '</svg>'
}

/** Большая «Т» за меню, уходящая за правый край. Пусто — тема без неё. */
export function markHtml(def: ThemeDef, variant: Variant): string {
  const p = def.palettes[variant]
  const b = brandOf(def)
  if (b.mark === 'none') return ''
  const fill: LogoFill = b.mark === 'outline' ? { k: 'outline', w: 5 } : b.mark === 'logo' ? b.fill ?? { k: 'solid' } : { k: 'solid' }
  const { defs, body } = letter(fill, p, 'tmg')
  const op = b.markOpacity ?? (variant === 'dark' ? 0.07 : 0.08)
  return `<div class="tmark" style="left:22%;right:-14%;top:16%;bottom:7%;opacity:${op}">` +
    `<svg viewBox="0 0 ${LOGO_W} ${LOGO_H}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMaxYMid meet" style="display:block;width:100%;height:100%">` +
    (defs ? `<defs>${defs}</defs>` : '') + body + '</svg></div>'
}
