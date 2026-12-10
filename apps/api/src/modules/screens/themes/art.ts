/**
 * Рисунки декора тем экрана меню: формы частиц (снежинка, сердце, лепесток…), картинки
 * (солнце, ракета, гирлянда…) и фоновые узоры. Простые SVG — их рисует любой WebView
 * плеера; цвета приходят из палитры вида темы (светлого или тёмного).
 */

export type Colors = readonly string[]
const at = (c: Colors, i: number): string => c[i % c.length] ?? '#ffffff'

export const svg = (viewBox: string, body: string): string =>
  `<svg viewBox="${viewBox}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">${body}</svg>`

/** Звезда с n лучами вокруг (cx, cy): r — внешний радиус, r2 — внутренний. */
export function starPath(cx: number, cy: number, r: number, r2: number, n = 5): string {
  const pts: string[] = []
  for (let i = 0; i < n * 2; i++) {
    const rad = i % 2 ? r2 : r
    const a = (Math.PI * i) / n - Math.PI / 2
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(1)},${(cy + rad * Math.sin(a)).toFixed(1)}`)
  }
  return `M${pts.join('L')}Z`
}

export const HEART = 'M12 21s-7.5-4.6-9.6-9.2C.9 8.3 3 4.5 6.6 4.5c2.2 0 3.6 1.3 5.4 3.3 1.8-2 3.2-3.3 5.4-3.3 3.6 0 5.7 3.8 4.2 7.3C19.5 16.4 12 21 12 21z'
export const SPADE = 'M12 2C9 6 3 9.5 3 14a4.5 4.5 0 008 2.8L10 22h4l-1-5.2A4.5 4.5 0 0021 14c0-4.5-6-8-9-12z'
export const CLUB = 'M12 2.5a4.3 4.3 0 00-3.6 6.7A4.3 4.3 0 1011 16.6L10 22h4l-1-5.4a4.3 4.3 0 102.6-7.4A4.3 4.3 0 0012 2.5z'
export const DIAMOND = 'M12 1.5L20 12 12 22.5 4 12z'
const LEAF = 'M12 2c3 2.6 3.2 5.2 2.4 6.8 1.8-1.4 4.2-1.6 6.6-.4-1 2.2-2.6 3.6-4.6 4 1.8.6 3 1.8 3.4 3.8-2.6.6-4.8 0-6.4-1.6.2 2 .2 3.6-.4 5.4h-2c-.6-1.8-.6-3.4-.4-5.4-1.6 1.6-3.8 2.2-6.4 1.6.4-2 1.6-3.2 3.4-3.8-2-.4-3.6-1.8-4.6-4 2.4-1.2 4.8-1 6.6.4C8.8 7.2 9 4.6 12 2z'

/** Формы частиц и знаков разделов: (цвет) → SVG 24×24. */
export const SHAPES: Record<string, (c: string) => string> = {
  dot: (c) => svg('0 0 24 24', `<circle cx="12" cy="12" r="10" fill="${c}"/>`),
  bokeh: (c) => svg('0 0 24 24', `<circle cx="12" cy="12" r="11" fill="${c}" fill-opacity=".35"/><circle cx="12" cy="12" r="11" fill="none" stroke="${c}" stroke-opacity=".6"/>`),
  bubble: (c) => svg('0 0 24 24', `<circle cx="12" cy="12" r="10" fill="none" stroke="${c}" stroke-width="1.6"/><circle cx="8.5" cy="8.5" r="2.2" fill="${c}" fill-opacity=".7"/>`),
  star: (c) => svg('0 0 24 24', `<path d="${starPath(12, 12.6, 11.5, 4.8)}" fill="${c}"/>`),
  sparkle: (c) => svg('0 0 24 24', `<path d="M12 0C12.9 8 16 11.1 24 12 16 12.9 12.9 16 12 24 11.1 16 8 12.9 0 12 8 11.1 11.1 8 12 0z" fill="${c}"/>`),
  heart: (c) => svg('0 0 24 24', `<path d="${HEART}" fill="${c}"/>`),
  spade: (c) => svg('0 0 24 24', `<path d="${SPADE}" fill="${c}"/>`),
  club: (c) => svg('0 0 24 24', `<path d="${CLUB}" fill="${c}"/>`),
  diamond: (c) => svg('0 0 24 24', `<path d="${DIAMOND}" fill="${c}"/>`),
  leaf: (c) => svg('0 0 24 24', `<path d="${LEAF}" fill="${c}"/>`),
  petal: (c) => svg('0 0 24 24', `<path d="M12 2C17 6 19 11 12 22 5 11 7 6 12 2z" fill="${c}"/><path d="M12 2v6" stroke="#fff" stroke-opacity=".35" stroke-width="1.2"/>`),
  confetti: (c) => svg('0 0 24 24', `<rect x="7" y="2" width="10" height="20" rx="1.5" fill="${c}"/>`),
  ribbon: (c) => svg('0 0 24 24', `<path d="M4 4c4 0 4 4 8 4s4-4 8-4M4 12c4 0 4 4 8 4s4-4 8-4" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`),
  clover: (c) => svg('0 0 24 24', `<g fill="${c}"><circle cx="12" cy="6.5" r="4.6"/><circle cx="6.8" cy="12.6" r="4.6"/><circle cx="17.2" cy="12.6" r="4.6"/></g><path d="M12 12c0 4 1 7 3.5 10" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round"/>`),
  note: (c) => svg('0 0 24 24', `<path d="M9 18.5V5l11-2.5v13" fill="none" stroke="${c}" stroke-width="2"/><ellipse cx="6" cy="18.6" rx="3.6" ry="2.8" fill="${c}"/><ellipse cx="17" cy="16" rx="3.6" ry="2.8" fill="${c}"/>`),
  flake: (c) => svg('0 0 24 24', `<g stroke="${c}" stroke-width="1.7" stroke-linecap="round" fill="none"><path d="M12 1v22M2.5 6.5l19 11M2.5 17.5l19-11"/><path d="M9.5 2.8L12 5.3l2.5-2.5M9.5 21.2L12 18.7l2.5 2.5M3 9.6l3.4-.9-.9-3.4M21 14.4l-3.4.9.9 3.4M3 14.4l3.4.9-.9 3.4M21 9.6l-3.4-.9.9-3.4"/></g>`),
  cap: (c) => svg('0 0 24 24', `<path d="M12 4L1 9l11 5 11-5z" fill="${c}"/><path d="M5.5 11.2V16c0 1.6 3 3 6.5 3s6.5-1.4 6.5-3v-4.8L12 14z" fill="${c}"/><path d="M21 9.6v6" stroke="${c}" stroke-width="1.4"/><circle cx="21" cy="16.4" r="1.2" fill="${c}"/>`),
  smile: (c) => svg('0 0 24 24', `<circle cx="12" cy="12" r="10.5" fill="${c}"/><g fill="#1c1c1c"><circle cx="8.4" cy="9.5" r="1.6"/><circle cx="15.6" cy="9.5" r="1.6"/></g><path d="M7 14c1.4 3 8.6 3 10 0" fill="none" stroke="#1c1c1c" stroke-width="1.7" stroke-linecap="round"/>`),
  bean: (c) => svg('0 0 24 24', `<ellipse cx="12" cy="12" rx="7" ry="10" fill="${c}"/><path d="M12 3c-3 5 3 13 0 18" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="1.4"/>`),
  spark: (c) => svg('0 0 24 24', `<circle cx="12" cy="12" r="4" fill="${c}"/><circle cx="12" cy="12" r="9" fill="${c}" fill-opacity=".25"/>`),
  balloon: (c) => svg('0 0 24 36', `<ellipse cx="12" cy="11" rx="9" ry="10.5" fill="${c}"/><path d="M10.5 21.4h3l-1.5 2.2z" fill="${c}"/><ellipse cx="8.6" cy="7" rx="2.2" ry="3.2" fill="#fff" fill-opacity=".35"/><path d="M12 23.6c-2 4 2 7 0 12" fill="none" stroke="${c}" stroke-opacity=".6" stroke-width=".8"/>`),
  bulb: (c) => svg('0 0 24 24', `<circle cx="12" cy="12" r="6" fill="${c}"/><circle cx="12" cy="12" r="11" fill="${c}" fill-opacity=".22"/>`),
  digit: (c) => svg('0 0 12 24', `<text x="6" y="18" text-anchor="middle" font-family="monospace" font-size="17" font-weight="700" fill="${c}">1</text>`),
  square: (c) => svg('0 0 24 24', `<rect x="3" y="3" width="18" height="18" fill="${c}"/>`),
  bar: (c) => svg('0 0 24 24', `<rect x="2" y="9" width="20" height="6" rx="1" fill="${c}"/>`),
  sun: (c) => svg('0 0 24 24', `<circle cx="12" cy="12" r="5.5" fill="${c}"/><g stroke="${c}" stroke-width="2" stroke-linecap="round"><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1"/></g>`),
  egg: (c) => svg('0 0 24 24', `<path d="M12 2c4.4 0 8 7 8 12.4A8 8 0 014 14.4C4 9 7.6 2 12 2z" fill="${c}"/><path d="M4.6 12.5c2.4 1.6 4.6 1.6 7.4 0s5-1.6 7.4 0" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.4"/>`),
  daisy: (c) => svg('0 0 24 24', `<g fill="${c}">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<ellipse cx="12" cy="5" rx="2.6" ry="4.6" transform="rotate(${a} 12 12)"/>`).join('')}</g><circle cx="12" cy="12" r="3.4" fill="#f5c518"/>`),
}

/** Картинки декора: (цвета) → SVG. Цвета — палитра декора вида темы по порядку. */
export const PROPS: Record<string, (c: Colors) => string> = {
  sun: (c) => svg('-50 -50 100 100', `<g fill="${at(c, 1)}" fill-opacity=".55">${Array.from({ length: 16 }, (_, i) => `<path d="M-3 -30L3 -30 0 -49z" transform="rotate(${i * 22.5})"/>`).join('')}</g>` +
    `<circle r="27" fill="${at(c, 0)}"/><circle r="27" fill="none" stroke="${at(c, 1)}" stroke-width="3" stroke-opacity=".6"/>`),
  moon: (c) => svg('0 0 100 100', `<circle cx="50" cy="50" r="46" fill="${at(c, 0)}"/><circle cx="34" cy="40" r="8" fill="${at(c, 1)}" fill-opacity=".35"/><circle cx="62" cy="66" r="11" fill="${at(c, 1)}" fill-opacity=".28"/><circle cx="66" cy="30" r="5" fill="${at(c, 1)}" fill-opacity=".3"/>`),
  planet: (c) => svg('0 0 140 100', `<circle cx="70" cy="50" r="34" fill="${at(c, 0)}"/><path d="M42 40c14-6 42-6 56 4M40 56c18 8 42 8 58-2" fill="none" stroke="${at(c, 1)}" stroke-opacity=".45" stroke-width="5"/>` +
    `<ellipse cx="70" cy="52" rx="66" ry="13" fill="none" stroke="${at(c, 2)}" stroke-width="5" transform="rotate(-14 70 52)"/><path d="M37 40a34 34 0 0166 0" fill="${at(c, 0)}"/>`),
  rocket: (c) => svg('0 0 60 120', `<path d="M30 4C44 18 48 42 46 78H14C12 42 16 18 30 4z" fill="${at(c, 0)}"/><circle cx="30" cy="44" r="8" fill="${at(c, 2)}" stroke="${at(c, 1)}" stroke-width="3"/>` +
    `<path d="M14 62L2 86l12-4zM46 62l12 24-12-4z" fill="${at(c, 1)}"/><path d="M22 4.5C25 3 35 3 38 4.5 35 9 25 9 22 4.5z" fill="${at(c, 1)}"/><path d="M18 80h24l-4 8H22z" fill="${at(c, 1)}"/>` +
    `<path d="M22 90c2 12 6 20 8 26 2-6 6-14 8-26z" fill="#ffb347"/><path d="M26 90c1 8 3 13 4 17 1-4 3-9 4-17z" fill="#fff3b0"/>`),
  garland: (c) => {
    const n = 14
    let body = `<path d="M0 8Q50 38 100 8T200 8T300 8T400 8" fill="none" stroke="${at(c, 4)}" stroke-width="1.6"/>`
    for (let i = 0; i < n; i++) {
      const x = 14 + i * 27.5
      const y = 8 + 22 * Math.sin(((x % 100) / 100) * Math.PI)
      body += `<g class="gb${i % 3}"><circle cx="${x.toFixed(1)}" cy="${(y + 7).toFixed(1)}" r="9" fill="${at(c, i)}" fill-opacity=".35"/>` +
        `<ellipse cx="${x.toFixed(1)}" cy="${(y + 7).toFixed(1)}" rx="4" ry="5.5" fill="${at(c, i)}"/></g>`
    }
    return svg('0 0 400 44', body)
  },
  bunting: (c) => {
    let body = `<path d="M0 4Q100 24 200 4T400 4" fill="none" stroke="${at(c, 4)}" stroke-width="1.4"/>`
    for (let i = 0; i < 16; i++) {
      const x = 6 + i * 25
      const y = 4 + 10 * Math.sin(((x % 200) / 200) * Math.PI)
      body += `<path d="M${x} ${y.toFixed(1)}h18l-9 20z" fill="${at(c, i)}"/>`
    }
    return svg('0 0 400 36', body)
  },
  baubles: (c) => svg('0 0 120 150', [[20, 70, 15], [62, 110, 19], [100, 50, 13]].map(([x, len, r], i) =>
    `<path d="M${x} 0V${len}" stroke="${at(c, 4)}" stroke-width="1.2"/><rect x="${x! - 4}" y="${len}" width="8" height="6" rx="1" fill="${at(c, 3)}"/>` +
    `<circle cx="${x}" cy="${len! + 6 + r!}" r="${r}" fill="${at(c, i)}"/><circle cx="${x! - r! * 0.35}" cy="${len! + 6 + r! * 0.6}" r="${r! * 0.28}" fill="#fff" fill-opacity=".55"/>` +
    `<path d="M${x! - r!} ${len! + 6 + r!}q${r} ${r! * 0.5} ${r! * 2} 0" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.6"/>`).join('')),
  gifts: (c) => svg('0 0 130 70', `<rect x="4" y="26" width="52" height="44" rx="3" fill="${at(c, 0)}"/><rect x="26" y="26" width="8" height="44" fill="${at(c, 3)}"/><path d="M30 26c-14-16-22-2 0 0 22-2 14-16 0 0" fill="none" stroke="${at(c, 3)}" stroke-width="4"/>` +
    `<rect x="62" y="38" width="38" height="32" rx="3" fill="${at(c, 1)}"/><rect x="62" y="50" width="38" height="7" fill="${at(c, 3)}"/><rect x="104" y="44" width="24" height="26" rx="2" fill="${at(c, 2)}"/><rect x="113" y="44" width="6" height="26" fill="${at(c, 3)}"/>`),
  fir: (c) => svg('0 0 120 120', `<path d="M0 0L118 118" stroke="${at(c, 1)}" stroke-width="4"/>` +
    Array.from({ length: 11 }, (_, i) => { const p = 8 + i * 10; return `<path d="M${p} ${p}l-14 22M${p} ${p}l22 -14" stroke="${at(c, 0)}" stroke-width="5" stroke-linecap="round"/>` }).join('') +
    `<circle cx="62" cy="76" r="7" fill="${at(c, 2)}"/><circle cx="34" cy="44" r="5" fill="${at(c, 3)}"/>`),
  bigstar: (c) => svg('-60 -60 120 120', `<circle r="58" fill="${at(c, 0)}" fill-opacity=".14"/><circle r="34" fill="${at(c, 0)}" fill-opacity=".18"/>` +
    `<path d="M0 -56C3 -12 12 -3 56 0 12 3 3 12 0 56-3 12-12 3-56 0-12-3-3-12 0-56z" fill="${at(c, 0)}"/><path d="M0 -30C2 -6 6 -2 30 0 6 2 2 6 0 30-2 6-6 2-30 0-6-2-2-6 0-30z" fill="#fff" fill-opacity=".85" transform="rotate(45)"/>`),
  candles: (c) => svg('0 0 100 100', [[18, 44], [48, 28], [78, 50]].map(([x, y]) =>
    `<rect x="${x! - 7}" y="${y}" width="14" height="${100 - y!}" rx="2" fill="${at(c, 1)}"/><ellipse cx="${x}" cy="${y! - 9}" rx="4" ry="8" fill="#ffb347"/><ellipse cx="${x}" cy="${y! - 7}" rx="2" ry="4" fill="#fff6c8"/><circle cx="${x}" cy="${y! - 9}" r="14" fill="#ffd27a" fill-opacity=".2"/>`).join('')),
  tulips: (c) => svg('0 0 120 110', [[20, 34, 0], [44, 18, 1], [68, 30, 2], [92, 22, 0]].map(([x, y, k]) =>
    `<path d="M${x} 110C${x! + 2} 80 ${x} 60 ${x} ${y! + 20}" fill="none" stroke="${at(c, 3)}" stroke-width="3"/><path d="M${x! - 2} 96c-14-8-18-22-14-30 8 6 12 14 14 30z" fill="${at(c, 3)}"/>` +
    `<path d="M${x! - 11} ${y}c0 14 4 22 11 22s11-8 11-22l-6 7-5-9-5 9z" fill="${at(c, k!)}"/>`).join('')),
  mimosa: (c) => {
    let body = `<path d="M0 0C40 30 70 60 118 70M40 26C50 50 52 70 50 96M76 50c12 14 30 18 40 4" fill="none" stroke="${at(c, 3)}" stroke-width="2.4"/>`
    const pts = [[20, 14], [30, 22], [44, 30], [56, 40], [70, 48], [86, 56], [100, 62], [112, 66], [44, 44], [48, 58], [50, 72], [50, 86], [84, 60], [96, 66], [106, 58]]
    pts.forEach(([x, y], i) => { body += `<circle cx="${x}" cy="${y}" r="${4 + (i % 3)}" fill="${at(c, i % 2)}"/>` })
    return svg('0 0 120 100', body)
  },
  daisies: (c) => svg('0 0 120 100', [[24, 40, 15], [62, 24, 18], [98, 46, 13]].map(([x, y, r]) =>
    `<path d="M${x} 100Q${x! + 6} 70 ${x} ${y}" fill="none" stroke="${at(c, 3)}" stroke-width="2.5"/><g fill="${at(c, 0)}">` +
    Array.from({ length: 12 }, (_, i) => `<ellipse cx="${x}" cy="${y! - r! * 0.55}" rx="${(r! * 0.22).toFixed(1)}" ry="${(r! * 0.5).toFixed(1)}" transform="rotate(${i * 30} ${x} ${y})"/>`).join('') +
    `</g><circle cx="${x}" cy="${y}" r="${(r! * 0.32).toFixed(1)}" fill="${at(c, 1)}"/>`).join('')),
  blossom: (c) => {
    let body = `<path d="M120 0C90 18 70 30 40 70M84 24c-4 16-14 26-30 32M66 44c12 4 22 14 26 30" fill="none" stroke="${at(c, 3)}" stroke-width="3" stroke-linecap="round"/>`
    ;[[44, 66], [54, 56], [92, 74], [80, 22], [66, 38], [100, 10], [30, 80]].forEach(([x, y], i) => {
      body += `<g fill="${at(c, i % 2)}">${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="${x}" cy="${y! - 5}" rx="3.4" ry="5.4" transform="rotate(${a} ${x} ${y})"/>`).join('')}</g><circle cx="${x}" cy="${y}" r="2" fill="${at(c, 2)}"/>`
    })
    return svg('0 0 120 100', body)
  },
  maple: (c) => svg('0 0 120 120', `<path d="M120 0C96 30 70 52 30 70" fill="none" stroke="${at(c, 3)}" stroke-width="3"/>` +
    [[96, 24, 0, 28], [70, 48, 1, 32], [40, 66, 2, 26], [86, 52, 1, 20]].map(([x, y, k, s]) =>
      `<g transform="translate(${x! - s! / 2} ${y! - s! / 2}) scale(${s! / 24})"><path d="${LEAF}" fill="${at(c, k!)}"/></g>`).join('')),
  palm: (c) => svg('0 0 140 140', Array.from({ length: 7 }, (_, i) => {
    const a = -10 + i * 16
    return `<g transform="rotate(${a} 0 0)"><path d="M0 0Q70 -10 132 18" fill="none" stroke="${at(c, 1)}" stroke-width="3"/>` +
      Array.from({ length: 9 }, (_, j) => { const x = 14 + j * 13; const y = Math.round((x / 132) * 18 - Math.sin((x / 132) * Math.PI) * 8); return `<path d="M${x} ${y}l${8 - j * 0.4} ${22 - j * 1.6}M${x} ${y}l${10 - j * 0.6} ${-14 + j}" stroke="${at(c, i % 2 ? 0 : 3)}" stroke-width="5" stroke-linecap="round"/>` }).join('') + '</g>'
  }).join('')),
  hibiscus: (c) => svg('-30 -30 60 60', `<g fill="${at(c, 2)}">${[0, 72, 144, 216, 288].map((a) => `<path d="M0 0C-14 -10 -10 -28 0 -26 10 -28 14 -10 0 0z" transform="rotate(${a})"/>`).join('')}</g><path d="M0 0L6 -18" stroke="#ffd43b" stroke-width="2"/><circle cx="6" cy="-19" r="2.6" fill="#ffd43b"/>`),
  lemons: (c) => svg('0 0 130 110', `<path d="M130 0C100 24 80 40 54 52" fill="none" stroke="${at(c, 3)}" stroke-width="3"/>` +
    `<path d="M92 26c14-10 30-6 34 4-14 6-26 4-34-4zM70 40c-2-16 8-28 20-28 0 14-8 24-20 28z" fill="${at(c, 3)}"/>` +
    [[46, 62, 0], [86, 70, 0], [64, 92, 1]].map(([x, y, k]) => `<ellipse cx="${x}" cy="${y}" rx="22" ry="16" transform="rotate(-20 ${x} ${y})" fill="${at(c, k!)}"/><ellipse cx="${x! - 7}" cy="${y! - 6}" rx="6" ry="3" fill="#fff" fill-opacity=".5" transform="rotate(-20 ${x} ${y})"/>`).join('')),
  grapes: (c) => svg('0 0 120 130', `<path d="M120 0C100 14 84 20 64 24" fill="none" stroke="${at(c, 3)}" stroke-width="3"/><path d="M84 20c10 18 30 20 34 10-8-12-22-14-34-10z" fill="${at(c, 3)}"/>` +
    [[50, 36], [66, 38], [42, 50], [58, 52], [74, 52], [48, 66], [64, 68], [56, 82], [72, 82], [62, 96]].map(([x, y], i) =>
      `<circle cx="${x}" cy="${y}" r="9" fill="${at(c, i % 2)}"/><circle cx="${x! - 3}" cy="${y! - 3}" r="2.4" fill="#fff" fill-opacity=".35"/>`).join('')),
  magnifier: (c) => svg('0 0 100 100', `<circle cx="40" cy="40" r="28" fill="${at(c, 2)}" fill-opacity=".18" stroke="${at(c, 0)}" stroke-width="7"/><path d="M60 60l30 30" stroke="${at(c, 1)}" stroke-width="12" stroke-linecap="round"/><path d="M26 28a18 18 0 0118-10" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="4" stroke-linecap="round"/>`),
  fingerprint: (c) => svg('0 0 100 120', Array.from({ length: 9 }, (_, i) => {
    const r = 8 + i * 5.5
    return `<path d="M${50 - r} ${64 + i}a${r} ${r * 1.25} 0 0 1 ${r * 2} 0${i % 3 === 1 ? '' : `v${10 + i * 2}`}" fill="none" stroke="${at(c, 0)}" stroke-width="2.6" stroke-linecap="round"/>`
  }).join('')),
  knight: (c) => svg('0 0 80 100', `<path d="M14 94h56v-10H14zM20 84h44c0-14-6-22-6-34 0-6 4-10 4-16 0-14-14-28-34-28l-4 8-10 8-8 16 4 8 10-4 6-6c4 8-8 18-8 30z" fill="${at(c, 0)}"/><circle cx="34" cy="26" r="3" fill="${at(c, 1)}"/>`),
  king: (c) => svg('0 0 80 120', `<path d="M36 2h8v8h8v8h-8v8h-8v-8h-8v-8h8z" fill="${at(c, 0)}"/><path d="M40 30c-16 0-26 10-22 22l8 18h28l8-18c4-12-6-22-22-22zM22 74h36l4 22H18zM10 104h60v12H10z" fill="${at(c, 0)}"/>`),
  rook: (c) => svg('0 0 80 110', `<path d="M14 6h12v10h8V6h12v10h8V6h12v24l-10 8v40l8 8H16l8-8V38l-10-8zM8 92h64v14H8z" fill="${at(c, 0)}"/>`),
  roulette: (c) => {
    let body = `<circle r="48" fill="${at(c, 1)}"/>`
    for (let i = 0; i < 18; i++) body += `<path d="M0 0L${(46 * Math.cos((i * 20 * Math.PI) / 180)).toFixed(1)} ${(46 * Math.sin((i * 20 * Math.PI) / 180)).toFixed(1)}A46 46 0 0 1 ${(46 * Math.cos(((i + 1) * 20 * Math.PI) / 180)).toFixed(1)} ${(46 * Math.sin(((i + 1) * 20 * Math.PI) / 180)).toFixed(1)}z" fill="${i % 2 ? at(c, 0) : '#151515'}"/>`
    body += `<circle r="30" fill="${at(c, 3)}"/><circle r="24" fill="${at(c, 2)}" stroke="${at(c, 1)}" stroke-width="3"/><path d="M0 -20v40M-20 0h40" stroke="${at(c, 1)}" stroke-width="4"/><circle cx="0" cy="-38" r="3.4" fill="#fff"/>`
    return svg('-50 -50 100 100', body)
  },
  chips: (c) => svg('0 0 120 60', [[30, 0], [62, 1], [94, 2]].map(([x, k]) => [0, 1, 2].map((j) =>
    `<ellipse cx="${x}" cy="${46 - j * 8}" rx="24" ry="9" fill="${at(c, k! as number)}" stroke="#fff" stroke-opacity=".8" stroke-width="2" stroke-dasharray="5 5"/>`).join('')).join('')),
  mug: (c) => svg('0 0 80 90', `<path d="M60 32h8a10 10 0 010 20h-8" fill="none" stroke="${at(c, 3)}" stroke-width="6"/><rect x="8" y="22" width="54" height="66" rx="6" fill="${at(c, 2)}"/><path d="M16 32v48M28 32v48M40 32v48M52 32v48" stroke="#fff" stroke-opacity=".25" stroke-width="3"/>` +
    `<path d="M4 24c0-12 10-16 16-12 4-10 22-10 26 0 8-6 20 0 18 12z" fill="#fff7e6"/>`),
  pretzel: (c) => svg('0 0 100 80', `<path d="M50 60C30 76 6 66 8 44 10 20 40 14 50 34 60 14 90 20 92 44 94 66 70 76 50 60zM30 62L62 28M70 62L38 28" fill="none" stroke="${at(c, 3)}" stroke-width="11" stroke-linecap="round"/>` +
    [[24, 36], [76, 36], [50, 50], [40, 66], [62, 66]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.6" fill="#fff"/>`).join('')),
  books: (c) => svg('0 0 130 70', `<rect x="4" y="54" width="80" height="14" rx="2" fill="${at(c, 0)}"/><rect x="10" y="40" width="70" height="14" rx="2" fill="${at(c, 1)}"/><rect x="2" y="26" width="76" height="14" rx="2" fill="${at(c, 2)}"/>` +
    `<path d="M14 54v14M20 40v14M12 26v14" stroke="#fff" stroke-opacity=".5" stroke-width="2"/><path d="M92 68L118 8l8 4-26 60z" fill="${at(c, 3)}"/><path d="M118 8l8 4 2-6-6-3z" fill="#f4a9a8"/><path d="M92 68l1-9 7 3z" fill="#333"/>`),
  bell: (c) => svg('0 0 80 90', `<path d="M40 8c-16 0-24 14-24 32v16L6 70h68L64 56V40c0-18-8-32-24-32z" fill="${at(c, 0)}"/><circle cx="40" cy="78" r="8" fill="${at(c, 1)}"/><path d="M60 8c8 4 12 10 14 18" stroke="${at(c, 2)}" stroke-width="6" stroke-linecap="round" fill="none"/><path d="M28 30c2-8 6-12 12-13" stroke="#fff" stroke-opacity=".5" stroke-width="4" fill="none" stroke-linecap="round"/>`),
  pancakes: (c) => svg('0 0 120 70', [0, 1, 2, 3, 4].map((i) => `<ellipse cx="60" cy="${60 - i * 8}" rx="${52 - i * 2}" ry="10" fill="${i % 2 ? at(c, 0) : at(c, 1)}"/>`).join('') +
    `<path d="M40 22c6-10 34-10 40 0-8 6-32 6-40 0z" fill="#fff4c2"/><ellipse cx="60" cy="16" rx="10" ry="5" fill="${at(c, 2)}"/>`),
  ribbon: (c) => svg('0 0 140 140', `<g transform="rotate(45 70 70)"><rect x="-40" y="56" width="220" height="28" fill="${at(c, 0)}"/>` +
    [62, 70, 78].map((y) => `<rect x="-40" y="${y - 2}" width="220" height="5" fill="${at(c, 1)}"/>`).join('') + '</g>'),
  redstar: (c) => svg('0 0 100 100', `<path d="${starPath(50, 54, 46, 19)}" fill="${at(c, 2)}"/><path d="${starPath(50, 54, 46, 19)}" fill="none" stroke="${at(c, 3)}" stroke-width="3"/><path d="M50 8L50 54 93.7 39.8z" fill="#000" fill-opacity=".14"/>`),
  flag: (c) => svg('0 0 160 100', [['#ffffff', 0], [at(c, 0), 1], [at(c, 1), 2]].map(([col, i]) =>
    `<path d="M0 ${8 + (i as number) * 28}c40-14 80 14 160 0v28c-80 14-120-14-160 0z" fill="${col}"/>`).join('') +
    `<path d="M0 8c40-14 80 14 160 0v84c-80 14-120-14-160 0z" fill="none" stroke="#000" stroke-opacity=".12" stroke-width="2"/>`),
  wreath: (c) => {
    let body = `<ellipse cx="60" cy="40" rx="50" ry="24" fill="none" stroke="${at(c, 3)}" stroke-width="7"/>`
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      const x = 60 + 50 * Math.cos(a)
      const y = 40 + 24 * Math.sin(a)
      body += `<g fill="${at(c, i % 3)}">${[0, 72, 144, 216, 288].map((r) => `<ellipse cx="${x.toFixed(1)}" cy="${(y - 4).toFixed(1)}" rx="2.6" ry="4.4" transform="rotate(${r} ${x.toFixed(1)} ${y.toFixed(1)})"/>`).join('')}</g><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.8" fill="#ffd54a"/>`
    }
    body += `<path d="M18 52c-4 20 0 36 4 46M102 52c4 20 0 36-4 46M60 64c0 14 2 24 4 34" fill="none" stroke="${at(c, 0)}" stroke-width="3"/>`
    return svg('0 0 120 100', body)
  },
  eggs: (c) => svg('0 0 140 70', [[24, 0, -12], [62, 1, 6], [100, 2, -4], [126, 3, 14]].map(([x, k, r]) =>
    `<g transform="rotate(${r} ${x} 44)"><path d="M${x} 12c12 0 20 18 20 32a20 20 0 01-40 0c0-14 8-32 20-32z" fill="${at(c, k!)}"/>` +
    `<path d="M${x! - 19} 40c6 4 12 4 19 0s13-4 19 0M${x! - 18} 52c6 4 12 4 18 0s12-4 18 0" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="2.4"/></g>`).join('')),
  willow: (c) => svg('0 0 120 120', `<path d="M120 0C90 20 66 50 40 110M96 18c-6 24-6 40 2 62M72 40c-18 10-30 22-40 40" fill="none" stroke="${at(c, 3)}" stroke-width="2.6"/>` +
    [[110, 8], [100, 16], [88, 26], [78, 38], [68, 52], [58, 68], [50, 84], [44, 100], [96, 32], [94, 48], [96, 64], [60, 48], [48, 58], [38, 70]].map(([x, y], i) =>
      `<ellipse cx="${x}" cy="${y}" rx="4" ry="6" transform="rotate(${-30 + (i % 3) * 20} ${x} ${y})" fill="#e9e6df" stroke="#b9b3a6" stroke-width=".8"/>`).join('')),
  cup: (c) => svg('0 0 100 100', `<ellipse cx="50" cy="88" rx="44" ry="8" fill="${at(c, 1)}"/><path d="M16 46h60v18c0 16-14 26-30 26S16 80 16 64z" fill="${at(c, 0)}"/><path d="M76 52h6a10 10 0 010 20h-8" fill="none" stroke="${at(c, 0)}" stroke-width="6"/><ellipse cx="46" cy="46" rx="30" ry="6" fill="${at(c, 2)}"/>` +
    `<path class="steam" d="M36 36c-6-8 6-12 0-22M50 34c-6-8 6-12 0-22M64 36c-6-8 6-12 0-22" fill="none" stroke="${at(c, 3)}" stroke-width="3" stroke-linecap="round"/>`),
  vinyl: (c) => svg('-50 -50 100 100', `<circle r="48" fill="#111"/>${[40, 34, 28, 22].map((r) => `<circle r="${r}" fill="none" stroke="#fff" stroke-opacity=".1" stroke-width="1.4"/>`).join('')}<circle r="15" fill="${at(c, 0)}"/><circle r="3" fill="#111"/><path d="M-30 -30a42 42 0 0124-12" stroke="#fff" stroke-opacity=".3" stroke-width="3" fill="none"/>`),
  circle: (c) => svg('0 0 100 100', `<circle cx="50" cy="50" r="50" fill="${at(c, 0)}"/>`),
  ring: (c) => svg('0 0 100 100', `<circle cx="50" cy="50" r="44" fill="none" stroke="${at(c, 0)}" stroke-width="10"/>`),
  triangle: (c) => svg('0 0 100 90', `<path d="M50 0L100 90H0z" fill="${at(c, 1)}"/>`),
  block: (c) => svg('0 0 100 100', `<rect width="100" height="100" fill="${at(c, 2)}"/>`),
  halfdisc: (c) => svg('0 0 100 50', `<path d="M0 50a50 50 0 01100 0z" fill="${at(c, 3)}"/>`),
  arcs: (c) => svg('0 0 200 110', [0, 1, 2, 3, 4].map((i) => `<path d="M${10 + i * 16} 110a${90 - i * 16} ${90 - i * 16} 0 01${(90 - i * 16) * 2} 0" fill="none" stroke="${at(c, i)}" stroke-width="15"/>`).join('')),
  burst: (c) => svg('-60 -60 120 120', `<path d="${starPath(0, 0, 58, 36, 14)}" fill="${at(c, 0)}" stroke="#111" stroke-width="3"/><path d="${starPath(0, 0, 40, 26, 14)}" fill="${at(c, 1)}"/>`),
  awning: (c) => {
    let body = ''
    for (let i = 0; i < 20; i++) body += `<path d="M${i * 20} 0h20v24a10 10 0 01-20 0z" fill="${i % 2 ? '#ffffff' : at(c, 0)}"/>`
    return svg('0 0 400 36', body + `<path d="M0 1h400" stroke="#000" stroke-opacity=".2" stroke-width="2"/>`)
  },
  stamp: (c) => svg('-50 -50 100 100', `<g fill="none" stroke="${at(c, 0)}" stroke-width="3" opacity=".9"><circle r="46"/><circle r="38" stroke-width="1.6"/></g>` +
    `<path d="${starPath(0, 0, 14, 6)}" fill="${at(c, 0)}"/><path d="M-30 -6h-6M36 -6h-6M-30 6h-6M36 6h-6" stroke="${at(c, 0)}" stroke-width="3"/>`),
  doodles: (c) => svg('0 0 140 120', `<g fill="none" stroke="${at(c, 0)}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity=".9">` +
    `<path d="M20 70h40v14c0 12-8 20-20 20S20 96 20 84zM60 76h6a7 7 0 010 14h-6M32 60c-4-6 4-8 0-14M46 60c-4-6 4-8 0-14"/>` +
    `<path d="${starPath(104, 30, 14, 6)}"/><path d="M84 84c10-10 30-6 34 6s-10 22-20 14"/><path d="M8 20l14 6M14 10l4 14M30 8l-6 14"/></g>`),
  drifts: (c) => svg('0 0 400 60', `<path d="M0 60V34c40-20 80-24 120-6 40-24 90-26 140-4 40-18 90-18 140 2v34z" fill="${at(c, 0)}"/><path d="M0 60V44c50-14 100-12 160 0 60-16 140-14 240 2v14z" fill="${at(c, 1)}"/>`),
  waves: (c) => svg('0 0 400 60', `<path d="M0 22q25-16 50 0t50 0 50 0 50 0 50 0 50 0 50 0 50 0V60H0z" fill="${at(c, 0)}" fill-opacity=".55"/><path d="M0 34q25-14 50 0t50 0 50 0 50 0 50 0 50 0 50 0 50 0V60H0z" fill="${at(c, 1)}" fill-opacity=".8"/>`),
  mountains: (c) => svg('0 0 400 90', `<path d="M0 90L60 30l40 34 70-58 60 52 50-38 60 46 60-30v54z" fill="${at(c, 0)}"/><path d="M0 90l50-30 50 22 60-34 70 42 60-26 60 18 50-12v20z" fill="${at(c, 1)}"/>`),
  invader: (c) => {
    const rows = ['00100000100', '00010001000', '00111111100', '01101110110', '11111111111', '10111111101', '10100000101', '00011011000']
    let body = ''
    rows.forEach((r, y) => r.split('').forEach((b, x) => { if (b === '1') body += `<rect x="${x}" y="${y}" width="1" height="1" fill="${at(c, 0)}"/>` }))
    return svg('0 0 11 8', body)
  },
  pixheart: (c) => {
    const rows = ['0110110', '1111111', '1111111', '0111110', '0011100', '0001000']
    let body = ''
    rows.forEach((r, y) => r.split('').forEach((b, x) => { if (b === '1') body += `<rect x="${x}" y="${y}" width="1" height="1" fill="${at(c, 1)}"/>` }))
    return svg('0 0 7 6', body)
  },
  coin: (c) => svg('0 0 10 10', `<rect x="3" y="0" width="4" height="10" fill="${at(c, 2)}"/><rect x="1" y="1" width="8" height="8" fill="${at(c, 2)}"/><rect x="0" y="3" width="10" height="4" fill="${at(c, 2)}"/><rect x="4" y="2" width="2" height="6" fill="#fff" fill-opacity=".6"/>`),
  sax: (c) => svg('0 0 80 120', `<path d="M50 4l6 4-8 10v60c0 22-14 36-30 36S0 104 4 92c4-10 14-8 16 0 2 6 10 6 12-2V24z" fill="${at(c, 0)}"/>` +
    [36, 48, 60, 72].map((y) => `<circle cx="40" cy="${y}" r="3" fill="${at(c, 1)}"/>`).join('') + `<path d="M4 92c4-10 14-8 16 0" fill="${at(c, 1)}"/>`),
  glass: (c) => svg('0 0 70 110', `<path d="M8 6h54L54 52c-2 10-10 16-19 16S18 62 16 52z" fill="${at(c, 2)}" fill-opacity=".2" stroke="${at(c, 1)}" stroke-width="2.6"/><path d="M12 26h46L54 52c-2 10-10 16-19 16S18 62 16 52z" fill="${at(c, 0)}"/>` +
    `<path d="M35 68v32M18 104h34" stroke="${at(c, 1)}" stroke-width="3.4" stroke-linecap="round"/>`),
  cap: (c) => svg('0 0 120 80', `<path d="M60 6L4 30l56 24 56-24z" fill="${at(c, 0)}"/><path d="M24 40v20c0 8 16 14 36 14s36-6 36-14V40L60 54z" fill="${at(c, 0)}"/><path d="M106 34v28" stroke="${at(c, 1)}" stroke-width="3"/><path d="M100 62h12l-2 14h-8z" fill="${at(c, 1)}"/>`),
  smoke: (c) => svg('0 0 100 160', `<path d="M50 160c-20-30 20-40 0-70s20-40 0-80" fill="none" stroke="${at(c, 0)}" stroke-opacity=".5" stroke-width="10" stroke-linecap="round"/><path d="M60 150c-14-20 14-30 0-50s14-30 0-56" fill="none" stroke="${at(c, 0)}" stroke-opacity=".3" stroke-width="6" stroke-linecap="round"/>`),
  spotlight: (c) => svg('0 0 200 300', `<path d="M90 0h20l90 300H0z" fill="${at(c, 0)}" fill-opacity=".14"/><path d="M95 0h10l50 300H45z" fill="${at(c, 0)}" fill-opacity=".1"/>`),
  firework: (c) => {
    let body = ''
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      body += `<path d="M${(14 * Math.cos(a)).toFixed(1)} ${(14 * Math.sin(a)).toFixed(1)}L${(44 * Math.cos(a)).toFixed(1)} ${(44 * Math.sin(a)).toFixed(1)}" stroke="${at(c, 1 + (i % 2))}" stroke-width="3" stroke-linecap="round"/><circle cx="${(48 * Math.cos(a)).toFixed(1)}" cy="${(48 * Math.sin(a)).toFixed(1)}" r="2.4" fill="${at(c, 1 + ((i + 1) % 3))}"/>`
    }
    return svg('-50 -50 100 100', body)
  },
}

/** Фоновые узоры (плитка). (цвет) → SVG плитки; размер плитки задаёт тема. */
export const PATTERNS: Record<string, (c: string) => string> = {
  checker: (c) => svg('0 0 20 20', `<rect width="10" height="10" fill="${c}"/><rect x="10" y="10" width="10" height="10" fill="${c}"/>`),
  diamonds: (c) => svg('0 0 20 20', `<path d="M10 0L20 10 10 20 0 10z" fill="none" stroke="${c}" stroke-width=".8"/>`),
  tiles: (c) => svg('0 0 40 40', `<g fill="none" stroke="${c}" stroke-width="1.4"><rect x=".7" y=".7" width="38.6" height="38.6"/><circle cx="20" cy="20" r="9"/><path d="M20 5l4 8-4 4-4-4zM20 35l4-8-4-4-4 4zM5 20l8 4 4-4-4-4zM35 20l-8 4-4-4 4-4z"/><path d="M0 8A8 8 0 008 0M32 0a8 8 0 008 8M40 32a8 8 0 00-8 8M8 40a8 8 0 00-8-8"/></g>`),
  halftone: (c) => svg('0 0 12 12', `<circle cx="3" cy="3" r="2.2" fill="${c}"/><circle cx="9" cy="9" r="2.2" fill="${c}"/>`),
  dots: (c) => svg('0 0 16 16', `<circle cx="8" cy="8" r="1.4" fill="${c}"/>`),
  grid: (c) => svg('0 0 20 20', `<path d="M0 .5h20M.5 0v20" stroke="${c}" stroke-width="1"/>`),
  blinds: (c) => svg('0 0 20 20', `<path d="M-5 5L5 -5M-5 25L25 -5M15 25L25 15" stroke="${c}" stroke-width="5"/>`),
  scanlines: (c) => svg('0 0 4 4', `<rect width="4" height="1.4" fill="${c}"/>`),
  stripes: (c) => svg('0 0 20 20', `<rect width="10" height="20" fill="${c}"/>`),
  bavaria: (c) => svg('0 0 24 24', `<path d="M12 0L24 12 12 24 0 12z" fill="${c}"/>`),
  camo: (c) => svg('0 0 60 60', `<g fill="${c}"><path d="M4 8c8-6 18 2 14 10s-16 6-14-10zM34 2c10 2 14 12 6 16S26 12 34 2zM20 34c10-4 22 4 16 12s-20 2-16-12zM46 34c8 0 12 10 6 14s-12-6-6-14zM2 44c6-2 10 6 6 10s-10 0-6-10z"/></g>`),
  chalk: (c) => svg('0 0 80 80', `<g fill="${c}">${[[8, 12, 9], [40, 30, 14], [66, 64, 10], [20, 60, 12], [70, 14, 7]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill-opacity=".5"/>`).join('')}</g>`),
  lines: (c) => svg('0 0 20 20', `<path d="M0 19.5h20" stroke="${c}" stroke-width="1"/>`),
  wood: (c) => svg('0 0 120 40', `<g fill="none" stroke="${c}" stroke-width="1"><path d="M0 6c30-4 60 4 120 0M0 14c40 4 80-4 120 2M0 24c30-6 70 6 120-2M0 34c40 2 80-4 120 2"/><ellipse cx="70" cy="19" rx="8" ry="3"/></g>`),
  marble: (c) => svg('0 0 200 200', `<g fill="none" stroke="${c}" stroke-linecap="round"><path d="M-10 40C30 60 60 20 100 50S170 90 210 60" stroke-width="1.4"/><path d="M-10 140c40-20 70 20 110-10s60 30 110 0" stroke-width="2"/><path d="M60 -10c10 40-20 70 0 110s-10 70 10 110" stroke-width=".8"/><path d="M100 50c20 10 30 40 60 46" stroke-width=".7"/></g>`),
  brick: (c) => svg('0 0 120 60', `<g fill="none" stroke="${c}" stroke-width="2"><path d="M0 1h120M0 31h120M60 1v30M0 31v29M120 31v29"/></g>`),
  stars: (c) => svg('0 0 60 60', `<path d="${starPath(14, 16, 3, 1.3)}" fill="${c}"/><path d="${starPath(44, 40, 2.2, 1)}" fill="${c}"/><circle cx="40" cy="10" r=".9" fill="${c}"/><circle cx="12" cy="48" r=".9" fill="${c}"/>`),
  hearts: (c) => svg('0 0 40 40', `<g transform="translate(4 4) scale(.5)"><path d="${HEART}" fill="${c}"/></g><g transform="translate(24 24) scale(.4)"><path d="${HEART}" fill="${c}"/></g>`),
  folk: (c) => svg('0 0 40 40', `<g fill="none" stroke="${c}" stroke-width="1.4"><path d="M20 4c-6 6-6 12 0 16 6-4 6-10 0-16zM20 20c-6 6-6 12 0 16 6-4 6-10 0-16zM4 20c6-6 12-6 16 0-4 6-10 6-16 0zM20 20c6-6 12-6 16 0-4 6-10 6-16 0z"/></g>`),
  waves: (c) => svg('0 0 40 20', `<path d="M0 10q10-8 20 0t20 0" fill="none" stroke="${c}" stroke-width="1.2"/>`),
}

/** SVG → url(...) для CSS (data URI, безопасно кодированный). */
export const dataUri = (s: string): string => `url("data:image/svg+xml,${encodeURIComponent(s)}")`
