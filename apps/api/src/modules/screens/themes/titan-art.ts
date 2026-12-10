/**
 * Рисунки Титана: вещицы, которыми тема «одевает» логотип (шляпа мафиози, корона Дона,
 * шапка Деда Мороза, снег на крыльях…), и картинки клубных тем (ночной город, кулисы,
 * карты ролей, двуглавый Эльбрус…). Как и в art.ts — простые SVG, цвета из палитры.
 */
import { HEART, SPADE, starPath, svg, type Colors } from './art.js'

const at = (c: Colors, i: number, d = '#ffffff'): string => c[i] ?? d

/** Неровный снежный край над отрезком x0…x1 на высоте y (координаты логотипа). */
function snowEdge(x0: number, x1: number, y: number, seed: number): string {
  let d = `M${x0} ${y + 6}`
  let x = x0
  let i = seed
  while (x < x1) {
    const w = Math.min(16 + ((i * 7) % 13), x1 - x)
    const h = 9 + ((i * 5) % 9)
    d += `q${w / 2} ${-h} ${w} 0`
    x += w
    i++
  }
  return `${d}L${x1} ${y + 9}L${x0} ${y + 9}Z`
}

/** Окна домов ночного города: горят через одно-два, по формуле — одинаково при каждом опросе. */
function skyline(c: Colors): string {
  const houses: Array<[number, number, number]> = [[0, 40, 110], [38, 30, 140], [66, 46, 92], [110, 34, 162], [142, 50, 120], [190, 28, 100], [216, 44, 150], [258, 36, 82], [292, 48, 132], [338, 30, 104], [366, 34, 142]]
  let body = ''
  houses.forEach(([x, w, h], n) => {
    body += `<rect x="${x}" y="${170 - h}" width="${w}" height="${h}" fill="${at(c, 0)}"/>`
    for (let wy = 170 - h + 10; wy < 162; wy += 14) {
      for (let wx = x + 6; wx < x + w - 6; wx += 11) {
        if ((wx * 3 + wy * 7 + n * 11) % 5 === 0) body += `<rect x="${wx}" y="${wy}" width="5" height="7" fill="${at(c, 1)}"/>`
      }
    }
  })
  return svg('0 0 400 170', `<path d="M126 8v-8" stroke="${at(c, 0)}" stroke-width="3"/>` + body)
}

/** Ветвь лавра: листья вдоль дуги. */
function laurelBranch(flip: boolean, color: string): string {
  let leaves = ''
  for (let i = 0; i < 8; i++) {
    const t = i / 7
    const a = Math.PI * (0.55 + 0.75 * t)
    const x = 70 + Math.cos(a) * 56
    const y = 96 - Math.sin(a) * 84 + 20
    const rot = (a * 180) / Math.PI - 90 + (flip ? 30 : -30)
    const px = flip ? 140 - x : x
    leaves += `<ellipse cx="${px.toFixed(1)}" cy="${y.toFixed(1)}" rx="6" ry="13" transform="rotate(${(flip ? -rot : rot).toFixed(1)} ${px.toFixed(1)} ${y.toFixed(1)})" fill="${color}"/>`
  }
  return leaves
}

export const TITAN_PROPS: Record<string, (c: Colors) => string> = {
  /** Шляпа мафиози (федора): поля, тулья с заломом, лента. c: шляпа, лента. */
  fedora: (c) => svg('0 0 160 80', `<path d="M34 64C32 40 40 14 58 10c8-2 14 6 22 6s14-8 22-6c18 4 26 30 24 54z" fill="${at(c, 0)}"/>` +
    `<path d="M34 50h92v12H34z" fill="${at(c, 1)}"/><ellipse cx="80" cy="64" rx="78" ry="12" fill="${at(c, 0)}"/>` +
    `<path d="M4 62c20 8 132 8 152 0" fill="none" stroke="#ffffff" stroke-opacity=".18" stroke-width="2"/><path d="M80 18c-3 12-3 22 0 30" fill="none" stroke="#000000" stroke-opacity=".25" stroke-width="3"/>`),
  /** Корона Дона. c: золото, обруч, камни. */
  crown: (c) => svg('0 0 120 92', `<path d="M10 76L4 24l30 26L60 8l26 42 30-26-6 52z" fill="${at(c, 0)}"/><rect x="8" y="70" width="104" height="18" rx="3" fill="${at(c, 1)}"/>` +
    `<g fill="${at(c, 0)}"><circle cx="4" cy="21" r="6"/><circle cx="60" cy="6" r="6"/><circle cx="116" cy="21" r="6"/></g>` +
    `<g fill="${at(c, 2)}"><circle cx="30" cy="79" r="4.5"/><circle cx="60" cy="79" r="5.5"/><circle cx="90" cy="79" r="4.5"/></g>`),
  /** Роза Дона. c: цветок, стебель, сердцевина. */
  rose: (c) => svg('0 0 90 150', `<path d="M44 58C42 90 48 118 44 148" fill="none" stroke="${at(c, 1)}" stroke-width="6" stroke-linecap="round"/>` +
    `<path d="M45 102c-18-10-30-4-36 6 14 6 26 4 36-6zM46 88c16-12 30-8 36 0-12 8-26 8-36 0z" fill="${at(c, 1)}"/>` +
    `<path d="M45 6C22 6 8 24 12 42c4 16 18 24 33 24s29-8 33-24C82 24 68 6 45 6z" fill="${at(c, 0)}"/>` +
    `<path d="M45 18c-12 0-20 8-18 18 2 8 10 12 18 12s16-6 16-14-6-16-16-16z" fill="${at(c, 2)}"/>` +
    `<path d="M36 34c2-8 14-10 18-2 3 6-3 12-9 10M18 40c8 14 46 14 54 0" fill="none" stroke="${at(c, 0)}" stroke-width="3" stroke-linecap="round"/>`),
  /** Шапка Деда Мороза. c: красный, мех. */
  santa: (c) => svg('0 0 130 110', `<path d="M10 86C12 50 32 18 66 10c26-6 46 6 54 30-10-6-22-6-30 0 6 14 6 30 2 46z" fill="${at(c, 0, '#d62828')}"/>` +
    `<path d="M60 20c-14 10-24 34-26 62" fill="none" stroke="#000000" stroke-opacity=".14" stroke-width="10"/>` +
    `<rect x="0" y="80" width="100" height="26" rx="13" fill="${at(c, 1)}"/><circle cx="114" cy="50" r="13" fill="${at(c, 1)}"/>`),
  /** Снег на крыльях и букве — в координатах логотипа (кладётся x 0, y −24, w 368). */
  snowcap: (c) => svg('0 -24 368 120', `<g fill="${at(c, 0)}"><path d="${snowEdge(-6, 192, 0, 1)}"/><path d="${snowEdge(30, 156, 58, 4)}"/><path d="${snowEdge(204, 374, 0, 7)}"/></g>`),
  /** Звезда шерифа. c: золото, обводка. */
  badge: (c) => svg('-64 -64 128 128', `<path d="${starPath(0, 0, 54, 30, 6)}" fill="${at(c, 0)}" stroke="${at(c, 1)}" stroke-width="3"/>` +
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI * i) / 3 - Math.PI / 2
      return `<circle cx="${(Math.cos(a) * 56).toFixed(1)}" cy="${(Math.sin(a) * 56).toFixed(1)}" r="7" fill="${at(c, 0)}" stroke="${at(c, 1)}" stroke-width="2"/>`
    }).join('') + `<circle r="21" fill="none" stroke="${at(c, 1)}" stroke-width="3"/><path d="${starPath(0, 1, 13, 6)}" fill="${at(c, 1)}"/>`),
  /** Венецианская маска. c: маска, кайма, перья. */
  mask: (c) => svg('0 -30 170 120', `<path d="M150 28c14-20 14-42 2-56M142 30c22-12 30-34 26-52M156 34c10-4 14-14 12-24" fill="none" stroke="${at(c, 2)}" stroke-width="5" stroke-linecap="round"/>` +
    `<path fill-rule="evenodd" d="M8 30C34 8 62 18 80 28 98 18 126 8 152 30 150 58 128 76 104 72 90 70 84 62 80 54 76 62 70 70 56 72 32 76 10 58 8 30ZM30 40c8-9 22-9 30 2-8 10-22 10-30-2ZM100 42c8-11 22-11 30-2-8 12-22 12-30 2Z" fill="${at(c, 0)}" stroke="${at(c, 1)}" stroke-width="3"/>`),
  /** Ночной город с окнами. c: дома, свет в окнах. */
  skyline,
  /** Бархатная кулиса (левая; правая — flip). c: бархат, складки и ламбрекен, кисть. */
  curtain: (c) => svg('0 0 140 300', `<path d="M0 0H140C128 60 110 92 70 112 92 160 62 230 52 300H0Z" fill="${at(c, 0)}"/>` +
    `<g fill="none" stroke="${at(c, 1)}" stroke-opacity=".45" stroke-width="9"><path d="M22 0C28 100 16 200 18 300"/><path d="M58 0C62 60 50 90 44 112 40 170 36 240 36 300"/><path d="M96 0C92 40 84 70 70 92"/></g>` +
    `<path d="M0 0h140v24c-12 12-23 12-35 0-12 12-23 12-35 0-12 12-23 12-35 0-12 12-23 12-35 0z" fill="${at(c, 1)}"/>` +
    `<path d="M50 106c10 4 22 4 30-2" fill="none" stroke="${at(c, 2)}" stroke-width="5"/><path d="M76 104l-6 26h14z" fill="${at(c, 2)}"/>`),
  /** Лавровый венок. c: листья. */
  laurel: (c) => svg('0 0 140 120', laurelBranch(false, at(c, 0)) + laurelBranch(true, at(c, 0))),
  /** Кальян. c: металл, колба, угли, шланг. */
  hookah: (c) => svg('0 0 100 180', `<rect x="34" y="2" width="22" height="8" rx="3" fill="${at(c, 2)}"/><path d="M30 9h30l-4 18H34z" fill="${at(c, 0)}"/>` +
    `<ellipse cx="45" cy="30" rx="26" ry="5" fill="${at(c, 0)}"/><rect x="41" y="30" width="8" height="70" fill="${at(c, 0)}"/>` +
    `<g fill="${at(c, 0)}"><rect x="37" y="50" width="16" height="5" rx="2"/><rect x="37" y="76" width="16" height="5" rx="2"/></g>` +
    `<path d="M45 98c-26 0-36 22-36 44 0 22 16 34 36 34s36-12 36-34c0-22-10-44-36-44z" fill="${at(c, 1)}" fill-opacity=".85"/>` +
    `<path d="M49 64c22 0 36 22 34 52s-8 46 6 60" fill="none" stroke="${at(c, 3, at(c, 0))}" stroke-width="5" stroke-linecap="round"/>`),
  /** Веер карт ролей: мафия (пики), мирный (черви), шериф (звезда). c: карта, чёрный, красный, золото. */
  cards: (c) => {
    const card = (rot: number, sym: string) => `<g transform="rotate(${rot} 85 128)"><rect x="55" y="20" width="60" height="88" rx="8" fill="${at(c, 0)}" stroke="#000000" stroke-opacity=".25" stroke-width="2"/>${sym}</g>`
    return svg('0 0 170 132', card(-20, `<path d="${SPADE}" transform="translate(67 46) scale(1.5)" fill="${at(c, 1)}"/>`) +
      card(0, `<path d="${HEART}" transform="translate(67 46) scale(1.5)" fill="${at(c, 2)}"/>`) +
      card(20, `<path d="${starPath(85, 64, 19, 8)}" fill="${at(c, 3)}"/>`))
  },
  /** Двуглавый Эльбрус. c: склоны, снег. */
  elbrus: (c) => svg('0 0 300 120', `<path d="M0 120L70 58l22 14 44-52 24 22 22-24 50 56 22-12 46 58z" fill="${at(c, 0)}"/>` +
    `<path d="M120 38l16-18 14 13 10 9 22-24 22 25-10-2-12 8-12-9-10 8-10-6-12 8z" fill="${at(c, 1)}"/>`),
  /** Кубок турнира. c: золото, тень, подставка. */
  trophy: (c) => svg('0 0 120 140', `<path d="M24 14H12c-6 0-8 4-8 10 0 18 14 30 30 32M96 14h12c6 0 8 4 8 10 0 18-14 30-30 32" fill="none" stroke="${at(c, 0)}" stroke-width="7"/>` +
    `<path d="M22 6h76v26c0 30-18 50-38 50S22 62 22 32z" fill="${at(c, 0)}"/><path d="M78 12v20c0 20-8 34-20 42" fill="none" stroke="${at(c, 1)}" stroke-opacity=".35" stroke-width="7"/>` +
    `<rect x="52" y="80" width="16" height="24" fill="${at(c, 0)}"/><path d="M34 104h52l6 22H28z" fill="${at(c, 2, at(c, 0))}"/><rect x="22" y="124" width="76" height="12" rx="3" fill="${at(c, 0)}"/>` +
    `<path d="${starPath(60, 36, 13, 5.5)}" fill="${at(c, 1)}" fill-opacity=".5"/>`),
  /** Крылья логотипа в полосах (триколор, георгиевская лента) — кладётся x 0, y 0, w 368. c: полосы сверху вниз. */
  wings: (c) => {
    const band = (y0: number, h: number) => c.map((col, i) => `<rect x="-2" y="${(y0 + (h * i) / c.length).toFixed(1)}" width="200" height="${(h / c.length + 0.6).toFixed(1)}" fill="${col}"/>`).join('')
    return svg('0 0 368 339', `<defs><clipPath id="twing"><path d="M0 0H186L163 37H24ZM36 58H150L126 95H60Z"/></clipPath></defs>` +
      `<g clip-path="url(#twing)">${band(0, 37)}${band(58, 37)}</g>` +
      `<path d="M0 0H186L163 37H24ZM36 58H150L126 95H60Z" fill="none" stroke="#000000" stroke-opacity=".18" stroke-width="2"/>`)
  },
  /** Месяц. c: цвет. */
  moonc: (c) => svg('0 0 100 100', `<path d="M64 6A46 46 0 1 0 94 70 38 38 0 1 1 64 6Z" fill="${at(c, 0)}"/>`),
  /** Бант подарка. c: лента, узел. */
  bow: (c) => svg('0 0 120 76', `<path d="M60 34C40 4 8 6 12 30c3 18 30 14 48 4zM60 34c20-30 52-28 48-4-3 18-30 14-48 4z" fill="${at(c, 0)}"/>` +
    `<path d="M54 40L40 70l10-2 6 6 4-30zM66 40l14 30-10-2-6 6-4-30z" fill="${at(c, 0)}"/><circle cx="60" cy="35" r="9" fill="${at(c, 1, at(c, 0))}"/>`),
  /** Тыква-фонарь. c: тыква, тень, хвостик, свет внутри. */
  pumpkin: (c) => svg('0 0 110 92', `<path d="M52 16c0-8 4-14 12-14" fill="none" stroke="${at(c, 2)}" stroke-width="6" stroke-linecap="round"/>` +
    `<g fill="${at(c, 0)}"><ellipse cx="34" cy="54" rx="26" ry="34"/><ellipse cx="76" cy="54" rx="26" ry="34"/><ellipse cx="55" cy="54" rx="24" ry="36"/></g>` +
    `<path d="M40 22c-6 20-6 44 0 64M70 22c6 20 6 44 0 64" fill="none" stroke="${at(c, 1)}" stroke-width="3"/>` +
    `<g fill="${at(c, 3)}"><path d="M30 46l10-12 8 12zM62 46l10-12 8 12z"/><path d="M28 62h54l-6 12-7-6-7 8-7-8-7 8-7-8-7 6z"/></g>`),
  /** Летучая мышь. c: цвет. */
  bat: (c) => svg('0 0 100 50', `<path d="M50 14c-4-6-4-12 0-12 2 4 6 4 8 0 4 0 4 6 0 12 8-6 24-12 42-4-8 4-12 12-12 20-6-6-14-6-18 2-4-6-10-8-14-4-2-6-8-6-12 0-4-4-10-2-14 4-4-8-12-8-18-2 0-8-4-16-12-20 18-8 34-2 42 4z" fill="${at(c, 0)}"/>`),
}
