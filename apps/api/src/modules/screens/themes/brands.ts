/**
 * Логотип Титана в каждой теме: чем залита крылатая «Т» и во что одета. Координаты —
 * в рамке логотипа 368 × 339: верх буквы — x 210…368, y 0…95; ножка — x 136…230.
 * Свободные места: над буквой (шляпа, корона — sit: y = низ вещицы), справа от
 * ножки под перекладиной (x 236…368, y 105…330) и слева под крыльями (x 0…125, y 110…330).
 */
import type { Brand, LogoDress, Tone } from './types.js'

/** Вещица на макушке буквы: w — ширина, сажается низом на перекладину. */
const top = (prop: string, w: number, colors?: Tone[], rot = 0, dy = 14): LogoDress =>
  ({ prop, x: 289 - (w * K) / 2, y: dy, w: w * K, sit: true, rot, colors })
/** Вещицы крупнее, чем кажется по рамке: логотип на экране небольшой, мелочь не читается. */
const K = 1.25
/** Справа от ножки, под перекладиной. */
const right = (prop: string, w: number, colors?: Tone[], y = 140, rot = 0): LogoDress =>
  ({ prop, x: Math.min(302 - (w * K) / 2, 372 - w * K), y, w: w * K, rot, colors })
/** Слева, под крыльями. */
const left = (prop: string, w: number, colors?: Tone[], y = 150, rot = 0): LogoDress =>
  ({ prop, x: Math.max(64 - (w * K) / 2, -14), y, w: w * K, rot, colors })

const SNOW: LogoDress = { prop: 'snowcap', x: 0, y: -24, w: 368, colors: ['#ffffff'] }
/** Крылья в полосах — поверх крыльев логотипа. */
const WINGS = (c: Tone[]): LogoDress => ({ prop: 'wings', x: 0, y: 0, w: 368, colors: c })
const FEDORA = (c: Tone[]): LogoDress => top('fedora', 196, c, -6, 16)

export const BRANDS: Record<string, Brand> = {
  // Классические
  night: { dress: [right('moonc', 84, ['$brandHi'], 150), left('sparkle', 54, ['$brandHi'], 170)] },
  neon: { fill: { k: 'neon', c: '#c084fc' }, mark: 'outline', markOpacity: 0.12 },
  deco: { mark: 'outline', markOpacity: 0.1, dress: [top('diamond', 62, ['#d9b56d'], 0, 8), left('diamond', 58, ['#d9b56d'], 170)] },
  synth: { fill: { k: 'grad', c: ['#ff5ce1', '$brand'] }, mark: 'logo' },
  avant: { fill: { k: 'parts', c: ['$accent', '$title', '$brand'] }, mark: 'logo', markOpacity: 0.08 },
  dossier: { dress: [FEDORA(['$title', '$accent'])], mark: 'outline', markOpacity: 0.1 },
  halloween: {
    fill: { k: 'grad', c: ['#ff8a1f', '$brand'] },
    dress: [right('pumpkin', 116, ['#ff7a1a', '#c2410c', '#3f6212', '#ffe08a'], 190), left('bat', 104, ['$brandHi'], 150, -12)],
  },

  // Клубные
  city: { dress: [{ prop: 'moonc', x: 292, y: -78, w: 70, colors: ['#ffe7a0'], back: true }, right('star', 40, ['#ffd27a'], 170), left('star', 30, ['#ffd27a'], 200)] },
  don: { dress: [top('crown', 140, ['#e0b54a', '#b8902f', '#b3192e'], 0, 18), right('rose', 70, ['#b3192e', '#2f5a2a', '#6e0f1c'], 128, 18)], mark: 'logo' },
  roles: { dress: [right('cards', 150, ['#ffffff', '#14101f', '#d92b3f', '#e0a82a'], 120)] },
  masks: { dress: [right('mask', 140, ['#1a0b24', '#e0b54a', '#c79bff'], 150, -8)] },
  sheriff: { dress: [right('badge', 118, ['#e8b23f', '#7a4a1c'], 140, 10), FEDORA(['#5a3414', '#e8b23f'])] },
  velvet: { dress: [top('crown', 120, ['#e0b54a', '#b8902f', '#c2304a'], -8, 18), right('rose', 72, ['#c2304a', '#2f5a2a', '#7a0f24'], 130, 14)] },
  tournament: { dress: [{ prop: 'laurel', x: 100, y: 34, w: 318, back: true, colors: ['#e0b23a'] }, top('star', 60, ['#f5cc55'], 0, 6)] },
  elbrus: { dress: [SNOW, right('elbrus', 130, ['$d0', '#ffffff'], 250)] },
  hookah: { dress: [right('hookah', 64, undefined, 140), { prop: 'smoke', x: 190, y: -170, w: 200, back: true, opacity: 0.55 }] },

  // Общие
  noir: { dress: [FEDORA(['$title', '$brand'])], mark: 'outline', markOpacity: 0.1 },
  casino: { dress: [right('chips', 124, undefined, 170)] },
  chess: { fill: { k: 'pattern', name: 'checker', c: ['$brand', '$brandHi'] }, mark: 'logo', dress: [right('knight', 92, undefined, 150)] },
  sicily: { dress: [FEDORA(['#1d1d1d', '$brand']), right('lemons', 118, undefined, 160)] },
  detective: { dress: [right('magnifier', 128, undefined, 130, -18), FEDORA(['#3a2a20', '$accent'])] },
  marble: { mark: 'outline', markOpacity: 0.1, dress: [right('diamond', 70, ['$accent'], 170)] },
  chalk: { fill: { k: 'outline', c: '$brandHi', w: 16 }, mark: 'outline', dress: [left('star', 44, ['$sub'], 170), right('star', 34, ['$sub'], 200)] },
  coffee: { dress: [right('cup', 118, undefined, 160)] },
  wine: { dress: [right('grapes', 110, undefined, 130)] },
  jazz: { dress: [left('note', 58, ['$accent'], 160, -10), right('sax', 70, undefined, 120, 14)] },
  minimal: {},
  popart: { fill: { k: 'solid' }, dress: [{ prop: 'burst', x: 100, y: -70, w: 340, back: true }], mark: 'logo' },
  cyber: { fill: { k: 'neon', c: '#b06bff' }, mark: 'outline', markOpacity: 0.12 },
  arcade: { fill: { k: 'pattern', name: 'checker', c: ['$brand', '#5a3cc4'] }, dress: [right('invader', 100, undefined, 170)] },
  space: { dress: [{ prop: 'planet', x: 240, y: -70, w: 150, back: true }, left('sparkle', 50, ['#ffffff'], 170)] },
  autumn: { dress: [top('leaf', 64, ['$d0'], -24, 4), left('leaf', 52, ['$d2'], 190, 30), right('maple', 104, undefined, 170)] },
  winter: { dress: [SNOW, left('flake', 58, ['#dbeafe'], 170), right('flake', 44, ['#dbeafe'], 210)] },
  summer: { dress: [{ prop: 'sun', x: 230, y: -90, w: 170, back: true }] },
  whisky: { dress: [right('glass', 96, undefined, 160)] },

  // Праздники
  newyear: { dress: [{ prop: 'firework', x: 190, y: -110, w: 220, back: true }, SNOW], fill: { k: 'grad', c: ['#f8e3a3', '$brand'] } },
  yolka: { dress: [top('santa', 196, ['#d62828', '#ffffff'], 10, 26), right('baubles', 92, undefined, 130)] },
  christmas: { dress: [SNOW, top('bigstar', 84, undefined, 0, 6)] },
  students: { dress: [top('cap', 176, undefined, -8, 22), left('books', 104, undefined, 190)] },
  valentine: { dress: [right('heart', 112, ['#e11d48'], 150, 12), left('heart', 60, ['#fb7185'], 180, -14)], fill: { k: 'grad', c: ['#ff7aa8', '$brand'] } },
  feb23: { dress: [right('redstar', 110, undefined, 150)] },
  maslenitsa: { dress: [{ prop: 'sun', x: 200, y: -90, w: 190, back: true }, right('pancakes', 120, undefined, 180)] },
  march8: { dress: [right('mimosa', 130, undefined, 120), left('tulips', 104, undefined, 160)] },
  patrick: { dress: [right('clover', 104, ['#2f9e44'], 160, 12), FEDORA(['#1f7a3a', '#e0a800'])] },
  aprilfools: { fill: { k: 'parts', c: ['#ff5d73', '#ffb703', '$brand'] }, dress: [right('smile', 100, ['#ffd23f'], 170, 14)] },
  cosmos: { dress: [right('rocket', 90, undefined, 110, 24), { prop: 'planet', x: 0, y: -60, w: 110, back: true }] },
  easter: { dress: [right('eggs', 128, undefined, 200), left('willow', 98, undefined, 140)] },
  mayday: { dress: [right('tulips', 112, undefined, 150), left('balloon', 54, ['$d0'], 160)] },
  victory: { dress: [WINGS(['#1a1a1a', '#f08a00', '#1a1a1a', '#f08a00', '#1a1a1a']), top('redstar', 72, undefined, 0, 8)] },
  russia: { dress: [WINGS(['#ffffff', '#1c57b8', '#d52b1e']), right('star', 50, ['#ffffff'], 170)] },
  graduation: { dress: [top('cap', 176, undefined, 10, 22), right('confetti', 40, ['$d0'], 200)] },
  kupala: { dress: [top('wreath', 186, undefined, 0, 34)] },
  family: { dress: [right('daisies', 124, undefined, 150)] },
  knowledge: { dress: [right('bell', 100, undefined, 140, 12), left('books', 104, undefined, 190)] },
  oktoberfest: { dress: [right('mug', 110, undefined, 160), left('pretzel', 96, undefined, 190)] },
  unity: { dress: [WINGS(['#ffffff', '#1c57b8', '#d52b1e']), left('maple', 90, undefined, 180)] },
  mother: { dress: [right('tulips', 116, undefined, 140), left('heart', 58, ['#e11d48'], 180, -12)] },
}
