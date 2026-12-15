/**
 * Декор темы → HTML слоя #deco и CSS к нему. Случайность (места и скорости частиц) —
 * из генератора с зерном по теме и виду: ответ сервера одинаков от опроса к опросу,
 * и экран не перерисовывается без причины. Анимации — только transform/opacity,
 * частиц немного: ТВ-приставки слабые (см. замер в tv-menu.html).
 */
import { PATTERNS, PROPS, SHAPES, dataUri } from './art.js'
import { TITAN_PROPS } from './titan-art.js'
import type { DecoPart } from './types.js'

const f1 = (x: number): string => (Math.round(x * 10) / 10).toString()

/** Генератор случайных чисел с зерном (mulberry32). */
export function seeded(seed: string): () => number {
  let h = 1779033703 ^ seed.length
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  let a = h >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function rgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`
}

/** Свойство с префиксом -webkit- (старые WebView плееров). */
export const wk = (prop: string, value: string): string => `-webkit-${prop}:${value};${prop}:${value};`
const keyframes = (name: string, body: string): string =>
  `@-webkit-keyframes ${name}{${body.replace(/transform:/g, '-webkit-transform:')}}@keyframes ${name}{${body}}`

const KEYFRAMES: Record<string, string> = {
  'g-fa': keyframes('g-fa', '0%{transform:translate3d(0,-14vh,0) rotate(0)}50%{transform:translate3d(3em,50vh,0) rotate(170deg)}100%{transform:translate3d(-1em,114vh,0) rotate(340deg)}'),
  'g-fb': keyframes('g-fb', '0%{transform:translate3d(0,-14vh,0) rotate(0)}50%{transform:translate3d(-3em,50vh,0) rotate(-150deg)}100%{transform:translate3d(1.5em,114vh,0) rotate(-300deg)}'),
  'g-drop': keyframes('g-drop', '0%{transform:translate3d(0,-14vh,0)}100%{transform:translate3d(0,114vh,0)}'),
  'g-rise': keyframes('g-rise', '0%{transform:translate3d(0,0,0)}50%{transform:translate3d(2em,-62vh,0)}100%{transform:translate3d(-1em,-124vh,0)}'),
  'g-float': keyframes('g-float', '0%,100%{transform:translate3d(0,0,0) rotate(0)}50%{transform:translate3d(1.2em,-1.8em,0) rotate(10deg)}'),
  'g-tw': keyframes('g-tw', '0%,100%{opacity:1;transform:scale(1)}50%{opacity:.15;transform:scale(.6)}'),
  // Не поворот: гирлянда висит у верхнего края во всю ширину, и при повороте её концы уходят
  // за край экрана — WebView приставки (Chrome 80) тогда рисует вверху куски низа меню.
  // Только вниз от места — за верхний край не заходит.
  'g-sway': keyframes('g-sway', '0%{transform:translate3d(0,0,0)}100%{transform:translate3d(0,.35em,0)}'),
  'g-spin': keyframes('g-spin', 'to{transform:rotate(360deg)}'),
  'g-bob': keyframes('g-bob', '0%{transform:translate3d(0,0,0)}100%{transform:translate3d(0,-.9em,0)}'),
  'g-pulse': keyframes('g-pulse', '0%{transform:scale(1);opacity:1}100%{transform:scale(1.07);opacity:.8}'),
  'g-blink': keyframes('g-blink', '0%{opacity:1}100%{opacity:.25}'),
  'g-drift': keyframes('g-drift', '0%{transform:translate3d(0,0,0)}100%{transform:translate3d(-6em,0,0)}'),
  'g-burst': keyframes('g-burst', '0%{transform:scale(.15);opacity:0}12%{opacity:1}55%{transform:scale(1);opacity:.95}100%{transform:scale(1.12);opacity:0}'),
  'g-steam': keyframes('g-steam', '0%{transform:translate3d(0,.6em,0);opacity:0}40%{opacity:.8}100%{transform:translate3d(0,-1.2em,0);opacity:0}'),
}

const ANIM: Record<string, { name: string; timing: string; dir: string; dur: number }> = {
  sway: { name: 'g-sway', timing: 'ease-in-out', dir: 'alternate', dur: 4 },
  spin: { name: 'g-spin', timing: 'linear', dir: 'normal', dur: 120 },
  bob: { name: 'g-bob', timing: 'ease-in-out', dir: 'alternate', dur: 3 },
  pulse: { name: 'g-pulse', timing: 'ease-in-out', dir: 'alternate', dur: 2.6 },
  blink: { name: 'g-blink', timing: 'ease-in-out', dir: 'alternate', dur: 1.8 },
  drift: { name: 'g-drift', timing: 'ease-in-out', dir: 'alternate', dur: 9 },
  burst: { name: 'g-burst', timing: 'ease-out', dir: 'normal', dur: 3.4 },
}

const anim = (name: string, dur: number, timing: string, delay: number, dir = 'normal'): string =>
  wk('animation', `${name} ${f1(dur)}s ${timing} ${f1(delay)}s infinite ${dir}`)

/** Соотношение сторон из viewBox SVG — чтобы картинка не искажалась. */
function aspectOf(s: string): number {
  const m = /viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/.exec(s)
  return m ? Number(m[4]) / Number(m[3]) : 1
}

export type DecoOut = { html: string; css: string }

/** Собрать декор темы в одном виде. colors — palette.deco этого вида. */
export function buildDeco(parts: readonly DecoPart[], colors: readonly string[], seed: string): DecoOut {
  const rnd = seeded(seed)
  const between = (a: number, b: number) => a + (b - a) * rnd()
  const color = (i: number) => colors[i % colors.length] ?? '#ffffff'
  const used = new Set<string>()
  let html = ''
  let css = ''

  parts.forEach((p, idx) => {
    if (p.k === 'pattern') {
      const draw = PATTERNS[p.name]
      if (!draw) return
      css += `.t-gen .gp${idx}{top:0;left:0;right:0;bottom:0;background-image:${dataUri(draw(color(p.color ?? 0)))};` +
        `${wk('background-size', `${p.size}em ${p.size}em`)}opacity:${p.opacity}}`
      html += `<div class="gp${idx}"></div>`
      return
    }
    if (p.k === 'glow') {
      const c = color(p.color)
      const a = p.alpha ?? 0.3
      html += `<div style="left:${p.x}%;top:${p.y}%;width:${p.size}em;height:${p.size}em;margin:-${p.size / 2}em 0 0 -${p.size / 2}em;` +
        `border-radius:50%;background:radial-gradient(circle,${rgba(c, a)} 0%,${rgba(c, 0)} 66%)"></div>`
      return
    }
    if (p.k === 'particles') {
      const draw = SHAPES[p.shape]
      if (!draw) return
      const [d0, d1] = p.dur ?? (p.motion === 'twinkle' ? [2.5, 5] : p.motion === 'float' ? [6, 11] : [14, 26])
      for (let i = 0; i < p.n; i++) {
        const size = between(p.size[0], p.size[1])
        const dur = between(d0, d1)
        const delay = -between(0, dur)
        const op = p.opacity ?? 0.8
        const img = draw(color(p.colors[i % p.colors.length] ?? 0))
        const h = size * aspectOf(img)
        let pos: string
        let a: string
        if (p.motion === 'fall') {
          const name = i % 2 ? 'g-fb' : 'g-fa'
          used.add(name)
          pos = `left:${f1(between(-2, 98))}%;top:0`
          a = anim(name, dur, 'linear', delay)
        } else if (p.motion === 'drop') {
          used.add('g-drop')
          pos = `left:${f1(between(0, 98))}%;top:0`
          a = anim('g-drop', dur, 'linear', delay)
        } else if (p.motion === 'rise') {
          used.add('g-rise')
          pos = `left:${f1(between(0, 96))}%;top:105%`
          a = anim('g-rise', dur, 'linear', delay)
        } else if (p.motion === 'float') {
          used.add('g-float')
          pos = `left:${f1(between(2, 94))}%;top:${f1(between(14, 92))}%`
          a = anim('g-float', dur, 'ease-in-out', delay)
        } else {
          used.add('g-tw')
          pos = `left:${f1(between(1, 98))}%;top:${f1(between(1, 96))}%`
          a = anim('g-tw', dur, 'ease-in-out', delay)
        }
        html += `<div style="${pos};width:${f1(size)}em;height:${f1(h)}em;opacity:${op};${a}">${img}</div>`
      }
      return
    }
    const draw = PROPS[p.name] ?? TITAN_PROPS[p.name]
    if (!draw) return
    // Высота задана — полоса (гирлянда, навес) тянется по ширине, а не вписывается.
    const pc = p.colors ? p.colors.map((i) => color(i)) : colors
    const img = p.h ? draw(pc).replace('xMidYMid meet', 'none') : draw(pc)
    const h = p.h ?? Math.round(p.w * aspectOf(img) * 10) / 10
    const tf: string[] = []
    if (p.rot) tf.push(`rotate(${p.rot}deg)`)
    if (p.flip) tf.push('scaleX(-1)')
    const tfCss = tf.length ? wk('transform', tf.join(' ')) : ''
    let inner = img
    if (p.anim) {
      const a = ANIM[p.anim]
      if (a) {
        used.add(a.name)
        const origin = p.anim === 'sway' ? wk('transform-origin', '50% 0') : ''
        const delay = p.anim === 'burst' ? -between(0, p.dur ?? a.dur) : 0
        inner = `<div style="width:100%;height:100%;${origin}${anim(a.name, p.dur ?? a.dur, a.timing, delay, a.dir)}">${img}</div>`
      }
    }
    const op = p.opacity !== undefined ? `opacity:${p.opacity};` : ''
    if (p.at.startsWith('band-')) {
      // Место на ленте рассчитывает страница после раскладки (afterRender).
      const along = p.at === 'band-l' ? 0.04 + p.x : p.at === 'band-r' ? 0.96 - p.x : 0.5 + p.x
      html += `<div class="onband" data-x="${f1(along * 100)}" data-sink="${p.y}" style="visibility:hidden;width:${p.w}em;height:${h}em;${op}${tfCss}">${inner}</div>`
      return
    }
    const hx = p.at === 'tl' || p.at === 'bl' ? 'left' : 'right'
    const vy = p.at === 'tl' || p.at === 'tr' ? 'top' : 'bottom'
    html += `<div style="${hx}:${p.x}em;${vy}:${p.y}em;width:${p.w}em;height:${h}em;${op}${tfCss}">${inner}</div>`
  })

  for (const name of used) css += KEYFRAMES[name] ?? ''
  if (html.includes('class="gb')) {
    css += KEYFRAMES['g-blink'] + '.t-gen .gb0,.t-gen .gb1,.t-gen .gb2{' + wk('animation', 'g-blink 1.4s ease-in-out infinite alternate') + '}' +
      '.t-gen .gb1{' + wk('animation-delay', '.47s') + '}.t-gen .gb2{' + wk('animation-delay', '.93s') + '}'
  }
  if (html.includes('class="steam"')) {
    css += KEYFRAMES['g-steam'] + '.t-gen .steam{' + wk('animation', 'g-steam 3.2s ease-in-out infinite') + '}'
  }
  return { html, css }
}
