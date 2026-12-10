/**
 * Праздничные темы экрана меню. Даты — для автоматической смены темы («Праздники
 * сами» в HUB): в эти дни экран показывает тему праздника, потом возвращается к
 * выбранной. По просьбе владельца — без мусульманских и еврейских праздников.
 */
import { F, pal } from './general.js'
import type { ThemeDef } from './types.js'

export const HOLIDAY_THEMES: ThemeDef[] = [
  {
    key: 'newyear', name: 'Новогодняя ночь', note: 'Салют, звёзды, золото', group: 'holiday', native: 'dark',
    holiday: { window: { from: '12-28', to: '01-08' }, dates: '28 декабря – 8 января' },
    style: { title: { ...F('Playfair Display', 900), spacing: 0.06, effect: 'glow' }, head: { ...F('Montserrat', 700), upper: true, spacing: 0.14 }, mark: 'sparkle', rule: 'double', band: 'round' },
    deco: [
      { k: 'prop', name: 'firework', at: 'tr', x: 6, y: 2, w: 16, anim: 'burst', dur: 3.6 },
      { k: 'prop', name: 'firework', at: 'tr', x: 26, y: 6, w: 11, anim: 'burst', dur: 4.4 },
      { k: 'prop', name: 'firework', at: 'tl', x: 60, y: 1, w: 12, anim: 'burst', dur: 5 },
      { k: 'particles', shape: 'star', n: 10, colors: [0, 1], size: [0.6, 1.2], motion: 'twinkle', opacity: 0.9 },
      { k: 'particles', shape: 'flake', n: 6, colors: [3], size: [0.8, 1.6], motion: 'fall', opacity: 0.5 },
    ],
    palettes: {
      dark: pal({ bg: '#0a1230', bg2: '#060b1f', glow: '#f5d27a', title: '#f8e3a3', sub: '#f5d27a', head: '#f8e3a3', ink: '#eef1ff', price: '#ffffff', accent: '#e5c062', band: ['#7a5f16', '#1b2550'], bandInk: '#ffffff', bandHead: '#ffe9a8', deco: ['#f5d27a', '#ffffff', '#e5c062', '#c0c8ff'] }),
      light: pal({ bg: '#fbf8ef', bg2: '#f1ead6', glow: '#e5c062', title: '#1b2550', sub: '#7a5f16', head: '#1b2550', ink: '#141a33', price: '#1b2550', accent: '#b8902f', band: ['#1b2550', '#7a5f16'], bandInk: '#ffffff', bandHead: '#ffe9a8', deco: ['#c9a13b', '#3c4a8c', '#c9a13b', '#8a96c8'] }),
    },
  },
  {
    key: 'yolka', name: 'Ёлка', note: 'Гирлянда, шары и подарки', group: 'holiday', native: 'dark',
    holiday: { window: { from: '12-15', to: '12-27' }, dates: '15–27 декабря' },
    style: { title: { ...F('Lobster', 400), upper: false, size: 9 }, head: { ...F('Montserrat', 800), upper: true, spacing: 0.08 }, mark: 'star', rule: 'line', band: 'round' },
    deco: [
      { k: 'prop', name: 'garland', at: 'tl', x: 0, y: 0, w: 180, h: 7 },
      { k: 'prop', name: 'baubles', at: 'tr', x: 3, y: 0, w: 14, anim: 'sway', dur: 5 },
      { k: 'prop', name: 'gifts', at: 'band-r', x: 0.02, y: 0.95, w: 20 },
      { k: 'particles', shape: 'flake', n: 8, colors: [2], size: [0.8, 1.8], motion: 'fall', opacity: 0.55 },
    ],
    palettes: {
      dark: pal({ bg: '#0d2818', bg2: '#071a0f', glow: '#ffd166', title: '#ffe08a', sub: '#f4a6a6', head: '#ffd166', ink: '#f1f8f1', price: '#ffffff', accent: '#e63946', band: ['#b3202c', '#14532d'], bandInk: '#ffffff', bandHead: '#ffe08a', deco: ['#e63946', '#ffd166', '#a8dcf0', '#f1faee', '#7a8a7a'] }),
      light: pal({ bg: '#fbf9f4', bg2: '#eef4ee', title: '#b3202c', sub: '#14532d', head: '#14532d', ink: '#172a1c', price: '#b3202c', accent: '#b3202c', band: ['#14532d', '#b3202c'], bandInk: '#ffffff', bandHead: '#ffe08a', deco: ['#e63946', '#e0a800', '#1d8fbf', '#14532d', '#94a39a'] }),
    },
  },
  {
    key: 'christmas', name: 'Рождество', note: 'Вифлеемская звезда, ель, свечи', group: 'holiday', native: 'dark',
    holiday: { window: { from: '01-06', to: '01-08' }, dates: '6–8 января' },
    style: { title: { ...F('Ponomar', 400), upper: false, size: 9 }, head: { ...F('Cormorant Garamond', 700), upper: true, spacing: 0.14 }, mark: 'star', rule: 'double', band: 'square' },
    deco: [
      { k: 'prop', name: 'bigstar', at: 'tl', x: 62, y: 1, w: 14, anim: 'pulse', dur: 3 },
      { k: 'prop', name: 'fir', at: 'tr', x: -2, y: -2, w: 26, flip: true },
      { k: 'prop', name: 'candles', at: 'band-r', x: 0.03, y: 0.85, w: 10 },
      { k: 'particles', shape: 'flake', n: 8, colors: [1], size: [0.8, 1.6], motion: 'fall', opacity: 0.5 },
    ],
    palettes: {
      dark: pal({ bg: '#0b1638', bg2: '#070e26', glow: '#ffd98a', title: '#ffe6a8', sub: '#d9c08a', head: '#ffe6a8', ink: '#f2f4fb', price: '#ffffff', accent: '#d4af37', band: ['#7a1222', '#14214d'], bandInk: '#ffffff', bandHead: '#ffe6a8', deco: ['#2f6b3a', '#f2f4fb', '#d4af37', '#b91c1c'] }),
      light: pal({ bg: '#fbf7ec', bg2: '#f1e8d2', glow: '#d4af37', title: '#14214d', sub: '#7a5f16', head: '#14214d', ink: '#1a1f33', price: '#7a1222', accent: '#b08d2a', band: ['#14214d', '#7a1222'], bandInk: '#ffffff', bandHead: '#ffe6a8', deco: ['#2f6b3a', '#9aa4c8', '#d4af37', '#b91c1c'] }),
    },
  },
  {
    key: 'students', name: 'Татьянин день', note: 'День студента: шапочки и книги', group: 'holiday', native: 'dark',
    holiday: { window: { from: '01-24', to: '01-25' }, dates: '24–25 января' },
    style: { title: { ...F('Jura', 700), spacing: 0.04 }, head: { ...F('Jura', 700), upper: true, spacing: 0.06 }, mark: 'cap', rule: 'line', band: 'round' },
    deco: [
      { k: 'particles', shape: 'cap', n: 5, colors: [0], size: [2, 3.2], motion: 'float', opacity: 0.4 },
      { k: 'prop', name: 'books', at: 'band-r', x: 0.02, y: 0.9, w: 18 },
      { k: 'particles', shape: 'confetti', n: 8, colors: [1, 2, 3], size: [0.6, 1], motion: 'fall', opacity: 0.6 },
    ],
    palettes: {
      dark: pal({ bg: '#0c1a3a', bg2: '#08122a', glow: '#60a5fa', title: '#ffffff', sub: '#fbbf24', head: '#fbbf24', ink: '#e8efff', price: '#ffffff', accent: '#fbbf24', band: ['#1d4ed8', '#172554'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#e2e8f0', '#fbbf24', '#60a5fa', '#ef4444'] }),
      light: pal({ bg: '#f3f7ff', bg2: '#e3ecff', title: '#1e3a8a', sub: '#92400e', head: '#1e3a8a', ink: '#0f1b3d', price: '#1e3a8a', accent: '#d97706', band: ['#1e3a8a', '#1d4ed8'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#1e293b', '#f59e0b', '#3b82f6', '#ef4444'] }),
    },
  },
  {
    key: 'valentine', name: 'День влюблённых', note: 'Сердца поднимаются вверх', group: 'holiday', native: 'dark',
    holiday: { window: { from: '02-10', to: '02-14' }, dates: '10–14 февраля' },
    style: { title: { ...F('Great Vibes', 400), upper: false, size: 10 }, head: { ...F('Comfortaa', 700), upper: true, spacing: 0.08 }, mark: 'heart', rule: 'line', band: 'pill' },
    deco: [
      { k: 'pattern', name: 'hearts', size: 10, opacity: 0.04 },
      { k: 'particles', shape: 'heart', n: 10, colors: [0, 1, 2], size: [1.4, 3], motion: 'rise', opacity: 0.6, dur: [16, 28] },
    ],
    palettes: {
      dark: pal({ bg: '#2a0614', bg2: '#1a030c', glow: '#ff4d8d', title: '#ffd1e1', sub: '#ff8fb1', head: '#ffb3cc', ink: '#fff0f5', price: '#ffffff', accent: '#ff4d8d', band: ['#be123c', '#5c0a24'], bandInk: '#ffffff', bandHead: '#ffd1e1', deco: ['#ff4d8d', '#ff8fb1', '#e11d48'] }),
      light: pal({ bg: '#fff1f4', bg2: '#ffe0e8', title: '#be123c', sub: '#be123c', head: '#9f1239', ink: '#3b0a17', price: '#be123c', accent: '#e11d48', band: ['#be123c', '#9f1239'], bandInk: '#ffffff', bandHead: '#ffe4ec', deco: ['#fb7185', '#f43f5e', '#fda4af'] }),
    },
  },
  {
    key: 'feb23', name: '23 февраля', note: 'Красная звезда и хаки', group: 'holiday', native: 'dark',
    holiday: { window: { from: '02-20', to: '02-23' }, dates: '20–23 февраля' },
    style: { title: { ...F('Days One', 400), spacing: 0.04, size: 7 }, head: { ...F('Oswald', 700), upper: true, spacing: 0.1 }, mark: 'star', rule: 'thick', band: 'square' },
    deco: [
      { k: 'pattern', name: 'camo', size: 30, opacity: 0.07 },
      { k: 'prop', name: 'redstar', at: 'tr', x: 5, y: 1, w: 14, anim: 'pulse', dur: 3 },
      { k: 'particles', shape: 'star', n: 6, colors: [1], size: [0.8, 1.4], motion: 'twinkle', opacity: 0.8 },
    ],
    palettes: {
      dark: pal({ bg: '#1c2414', bg2: '#12180c', glow: '#d4af37', title: '#f2d27a', sub: '#c9b27a', head: '#f2d27a', ink: '#eef0e6', price: '#ffffff', accent: '#c8102e', band: ['#8b0f22', '#2f3a22'], bandInk: '#ffffff', bandHead: '#f2d27a', deco: ['#4b5a33', '#d4af37', '#c8102e', '#e8c35a'] }),
      light: pal({ bg: '#f1efe4', bg2: '#e4e1cf', title: '#3d4a26', sub: '#8b0f22', head: '#3d4a26', ink: '#1c2414', price: '#8b0f22', accent: '#a50e24', band: ['#3d4a26', '#8b0f22'], bandInk: '#ffffff', bandHead: '#f2d27a', deco: ['#6b7a4a', '#b8902f', '#c8102e', '#e0b84a'] }),
    },
  },
  {
    key: 'maslenitsa', name: 'Масленица', note: 'Солнце, блины, узоры', group: 'holiday', native: 'light',
    holiday: { window: { easter: [-55, -49] }, dates: 'неделя перед Великим постом' },
    style: { title: { ...F('Ruslan Display', 400), spacing: 0.04 }, head: { ...F('Kurale', 400), upper: true, spacing: 0.06 }, mark: 'sun', rule: 'double', band: 'round' },
    deco: [
      { k: 'pattern', name: 'folk', size: 14, opacity: 0.06, color: 3 },
      { k: 'prop', name: 'sun', at: 'tr', x: -5, y: -5, w: 30, anim: 'spin', dur: 100 },
      { k: 'prop', name: 'pancakes', at: 'band-r', x: 0.03, y: 0.95, w: 16 },
    ],
    palettes: {
      light: pal({ bg: '#fff6df', bg2: '#ffe9b8', title: '#b91c1c', sub: '#9a3412', head: '#b91c1c', ink: '#3a1a0a', price: '#b91c1c', accent: '#e8890c', band: ['#b91c1c', '#9a3412'], bandInk: '#ffffff', bandHead: '#ffe08a', deco: ['#ffc93c', '#ff9f1c', '#e8a45c', '#b91c1c'] }),
      dark: pal({ bg: '#3a0d0d', bg2: '#240707', glow: '#ffb547', title: '#ffd35c', sub: '#ffb547', head: '#ffd35c', ink: '#fff1db', price: '#ffe08a', accent: '#ffb547', band: ['#b91c1c', '#5c1a0a'], bandInk: '#ffffff', bandHead: '#ffe08a', deco: ['#ffc93c', '#ff9f1c', '#e8a45c', '#ffd35c'] }),
    },
  },
  {
    key: 'march8', name: '8 Марта', note: 'Мимоза и тюльпаны', group: 'holiday', native: 'light',
    holiday: { window: { from: '03-05', to: '03-08' }, dates: '5–8 марта' },
    style: { title: { ...F('Marck Script', 400), upper: false, size: 9.4 }, head: { ...F('Comfortaa', 700), upper: true, spacing: 0.08 }, mark: 'petal', rule: 'line', band: 'pill' },
    deco: [
      { k: 'prop', name: 'mimosa', at: 'tr', x: -2, y: -2, w: 26 },
      { k: 'prop', name: 'tulips', at: 'band-l', x: 0, y: 0.85, w: 16 },
      { k: 'particles', shape: 'petal', n: 8, colors: [2], size: [1, 1.6], motion: 'fall', opacity: 0.6 },
    ],
    palettes: {
      light: pal({ bg: '#fff7fb', bg2: '#fdeef6', title: '#be185d', sub: '#86198f', head: '#9d174d', ink: '#331323', price: '#be185d', accent: '#db2777', band: ['#be185d', '#86198f'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#facc15', '#fde047', '#ec4899', '#4d7c0f'] }),
      dark: pal({ bg: '#2a0f22', bg2: '#1a0915', glow: '#f472b6', title: '#fbcfe8', sub: '#fde047', head: '#f9a8d4', ink: '#fdf2f8', price: '#ffffff', accent: '#f472b6', band: ['#be185d', '#581c4e'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#facc15', '#fde047', '#f472b6', '#65a30d'] }),
    },
  },
  {
    key: 'patrick', name: 'День святого Патрика', note: 'Клевер, золото, кружка', group: 'holiday', native: 'dark',
    holiday: { window: { from: '03-15', to: '03-17' }, dates: '15–17 марта' },
    style: { title: { ...F('Kurale', 400), spacing: 0.04, size: 8 }, head: { ...F('Oswald', 700), upper: true, spacing: 0.1 }, mark: 'clover', rule: 'line', band: 'round' },
    deco: [
      { k: 'particles', shape: 'clover', n: 10, colors: [0, 1], size: [1.4, 2.6], motion: 'fall', opacity: 0.6 },
      { k: 'prop', name: 'mug', at: 'band-r', x: 0.03, y: 0.9, w: 9 },
    ],
    palettes: {
      dark: pal({ bg: '#062a17', bg2: '#041d10', glow: '#4ade80', title: '#fcd34d', sub: '#86efac', head: '#86efac', ink: '#ecfdf3', price: '#fcd34d', accent: '#22c55e', band: ['#15803d', '#14532d'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#22c55e', '#4ade80', '#fcd34d', '#b45309'] }),
      light: pal({ bg: '#f2fbf4', bg2: '#e0f4e5', title: '#14532d', sub: '#92400e', head: '#166534', ink: '#0c2416', price: '#14532d', accent: '#16a34a', band: ['#166534', '#14532d'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#16a34a', '#4ade80', '#d4a017', '#b45309'] }),
    },
  },
  {
    key: 'aprilfools', name: '1 апреля', note: 'Смайлы и конфетти', group: 'holiday', native: 'light',
    holiday: { window: { from: '04-01', to: '04-01' }, dates: '1 апреля' },
    style: { title: { ...F('Rubik Bubbles', 400), spacing: 0.02, size: 7.6 }, head: { ...F('Rubik', 800), upper: true, spacing: 0.04 }, mark: 'star', rule: 'dotted', band: 'pill' },
    deco: [
      { k: 'particles', shape: 'smile', n: 5, colors: [0], size: [2.4, 3.6], motion: 'float', opacity: 0.7 },
      { k: 'particles', shape: 'confetti', n: 12, colors: [0, 1, 2, 3, 4], size: [0.6, 1.1], motion: 'fall', opacity: 0.8 },
    ],
    palettes: {
      light: pal({ bg: '#fffbe6', bg2: '#fff1c2', title: '#7c3aed', sub: '#be185d', head: '#7c3aed', ink: '#1f1633', price: '#be185d', accent: '#f59e0b', band: ['#7c3aed', '#be185d'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#facc15', '#22d3ee', '#f472b6', '#a3e635', '#7c3aed'] }),
      dark: pal({ bg: '#1a1033', bg2: '#120a24', glow: '#f472b6', title: '#fde047', sub: '#22d3ee', head: '#f9a8d4', ink: '#f5f3ff', price: '#fde047', accent: '#22d3ee', band: ['#6d28d9', '#be185d'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#facc15', '#22d3ee', '#f472b6', '#a3e635', '#a78bfa'] }),
    },
  },
  {
    key: 'cosmos', name: 'День космонавтики', note: 'Ракета на старте', group: 'holiday', native: 'dark',
    holiday: { window: { from: '04-10', to: '04-12' }, dates: '10–12 апреля' },
    style: { title: { ...F('Stalinist One', 400), size: 5.6, spacing: 0.02 }, head: { ...F('Unbounded', 600), upper: true, spacing: 0.04 }, mark: 'star', rule: 'line', band: 'square' },
    deco: [
      { k: 'particles', shape: 'dot', n: 14, colors: [3], size: [0.3, 0.7], motion: 'twinkle', opacity: 0.9 },
      { k: 'particles', shape: 'sparkle', n: 4, colors: [4], size: [1, 1.8], motion: 'twinkle', opacity: 0.8 },
      { k: 'prop', name: 'rocket', at: 'tr', x: 8, y: 2, w: 9, rot: 35, anim: 'bob', dur: 2.4 },
    ],
    palettes: {
      dark: pal({ bg: '#0a0f2c', bg2: '#05081a', glow: '#ef4444', title: '#ffffff', sub: '#fca5a5', head: '#fecaca', ink: '#e5e9ff', price: '#ffffff', accent: '#ef4444', band: ['#b91c1c', '#1e2a5a'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#e5e7eb', '#b91c1c', '#93c5fd', '#ffffff', '#f59e0b'] }),
      light: pal({ bg: '#eef2ff', bg2: '#dbe4ff', title: '#b91c1c', sub: '#1e3a8a', head: '#1e3a8a', ink: '#0f1a3d', price: '#b91c1c', accent: '#dc2626', band: ['#1e3a8a', '#b91c1c'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#f8fafc', '#b91c1c', '#60a5fa', '#64748b', '#d97706'] }),
    },
  },
  {
    key: 'easter', name: 'Пасха', note: 'Крашеные яйца и верба', group: 'holiday', native: 'light',
    holiday: { window: { easter: [-2, 2] }, dates: 'Пасха и два дня до и после' },
    style: { title: { ...F('Alice', 400), spacing: 0.06, size: 8 }, head: { ...F('Alice', 400), upper: true, spacing: 0.1 }, mark: 'egg', rule: 'double', band: 'round' },
    deco: [
      { k: 'prop', name: 'eggs', at: 'band-l', x: 0, y: 0.8, w: 22 },
      { k: 'prop', name: 'willow', at: 'tr', x: -2, y: -2, w: 24 },
      { k: 'particles', shape: 'egg', n: 3, colors: [0, 2], size: [2, 3], motion: 'float', opacity: 0.22 },
    ],
    palettes: {
      light: pal({ bg: '#fffbef', bg2: '#f6efd9', title: '#7c2d12', sub: '#854d0e', head: '#7c2d12', ink: '#2b1a10', price: '#9a3412', accent: '#ca8a04', band: ['#7c2d12', '#3f6212'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#dc2626', '#f59e0b', '#7c3aed', '#16a34a'] }),
      dark: pal({ bg: '#1d1430', bg2: '#130d20', glow: '#fcd34d', title: '#fde68a', sub: '#fcd34d', head: '#fde68a', ink: '#faf5ff', price: '#ffffff', accent: '#fcd34d', band: ['#9a3412', '#3f6212'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#ef4444', '#f59e0b', '#a78bfa', '#22c55e'] }),
    },
  },
  {
    key: 'mayday', name: 'Мир, Труд, Май', note: 'Флажки, шары, тюльпаны', group: 'holiday', native: 'light',
    holiday: { window: { from: '04-29', to: '05-03' }, dates: '29 апреля – 3 мая' },
    style: { title: { ...F('Oswald', 700), spacing: 0.1, size: 7.6 }, head: { ...F('Oswald', 600), upper: true, spacing: 0.1 }, mark: 'star', rule: 'thick', band: 'square' },
    deco: [
      { k: 'prop', name: 'bunting', at: 'tl', x: 0, y: 0, w: 180, h: 6 },
      { k: 'particles', shape: 'balloon', n: 6, colors: [0, 1, 2, 3], size: [2.4, 3.6], motion: 'rise', opacity: 0.7, dur: [24, 36] },
      { k: 'prop', name: 'tulips', at: 'band-r', x: 0.03, y: 0.85, w: 14 },
    ],
    palettes: {
      light: pal({ bg: '#fffaf2', bg2: '#f6eedd', title: '#c1121f', sub: '#2b7a3a', head: '#c1121f', ink: '#1f1a14', price: '#c1121f', accent: '#c1121f', band: ['#c1121f', '#2b7a3a'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#e63946', '#f4a261', '#2a9d8f', '#2b7a3a', '#6b7280'] }),
      dark: pal({ bg: '#2a0a0d', bg2: '#1a0507', glow: '#ff6b6b', title: '#ffd166', sub: '#ff8a8a', head: '#ffd166', ink: '#fff3f0', price: '#ffffff', accent: '#ff4d4d', band: ['#c1121f', '#1f5c2c'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#e63946', '#f4a261', '#2a9d8f', '#3a9d4f', '#a1a1aa'] }),
    },
  },
  {
    key: 'victory', name: 'День Победы', note: 'Георгиевская лента, звезда, салют', group: 'holiday', native: 'dark',
    holiday: { window: { from: '05-06', to: '05-09' }, dates: '6–9 мая' },
    style: { title: { ...F('Oswald', 700), spacing: 0.14 }, head: { ...F('Oswald', 600), upper: true, spacing: 0.12 }, mark: 'star', rule: 'line', band: 'square' },
    deco: [
      { k: 'prop', name: 'ribbon', at: 'tr', x: -4, y: -4, w: 26 },
      { k: 'prop', name: 'redstar', at: 'tr', x: 21, y: 2, w: 10 },
      { k: 'prop', name: 'firework', at: 'tl', x: 62, y: 2, w: 12, anim: 'burst', dur: 4 },
      { k: 'prop', name: 'firework', at: 'tr', x: 34, y: 5, w: 10, anim: 'burst', dur: 4.8 },
    ],
    palettes: {
      dark: pal({ bg: '#140c0c', bg2: '#0b0606', glow: '#f59e0b', title: '#f5d27a', sub: '#f59e0b', head: '#f5d27a', ink: '#f5efe6', price: '#ffffff', accent: '#c8102e', band: ['#8b0f22', '#2a1d14'], bandInk: '#ffffff', bandHead: '#f5d27a', deco: ['#111111', '#f28c28', '#c8102e', '#f5d27a'] }),
      light: pal({ bg: '#fbf8f1', bg2: '#f1eadb', title: '#8b0f22', sub: '#92400e', head: '#8b0f22', ink: '#1d1410', price: '#8b0f22', accent: '#c8102e', band: ['#8b0f22', '#1d1410'], bandInk: '#ffffff', bandHead: '#f5d27a', deco: ['#111111', '#f28c28', '#c8102e', '#b8902f'] }),
    },
  },
  {
    key: 'russia', name: 'День России', note: 'Триколор и салют', group: 'holiday', native: 'light',
    holiday: { window: { from: '06-10', to: '06-12' }, dates: '10–12 июня' },
    style: { title: { ...F('Unbounded', 800), size: 6.6, spacing: 0.02 }, head: { ...F('Unbounded', 600), upper: true, spacing: 0.04 }, mark: 'star', rule: 'thick', band: 'square' },
    deco: [
      { k: 'prop', name: 'bunting', at: 'tl', x: 0, y: 0, w: 180, h: 5 },
      { k: 'prop', name: 'flag', at: 'tr', x: 4, y: 3, w: 20, anim: 'bob', dur: 3 },
      { k: 'prop', name: 'firework', at: 'tl', x: 60, y: 3, w: 12, anim: 'burst', dur: 4.2 },
    ],
    palettes: {
      light: pal({ bg: '#f7f9ff', bg2: '#e8eefc', title: '#0039a6', sub: '#c0261b', head: '#0039a6', ink: '#0f1b3d', price: '#c0261b', accent: '#d52b1e', band: ['#0039a6', '#c0261b'], bandInk: '#ffffff', deco: ['#0039a6', '#d52b1e', '#ffffff', '#94a3b8'] }),
      dark: pal({ bg: '#0a1a3d', bg2: '#06122b', glow: '#ffffff', title: '#ffffff', sub: '#93b4ff', head: '#ffffff', ink: '#eef3ff', price: '#ffffff', accent: '#ff4d40', band: ['#1d4fd8', '#b91c1c'], bandInk: '#ffffff', deco: ['#1d4fd8', '#e03a2e', '#ffffff', '#93b4ff'] }),
    },
  },
  {
    key: 'graduation', name: 'Выпускной', note: 'Шапочки в небо, конфетти', group: 'holiday', native: 'dark',
    holiday: { window: { from: '06-20', to: '06-30' }, dates: '20–30 июня' },
    style: { title: { ...F('Great Vibes', 400), upper: false, size: 10 }, head: { ...F('Montserrat', 700), upper: true, spacing: 0.14 }, mark: 'star', rule: 'double', band: 'round' },
    deco: [
      { k: 'particles', shape: 'cap', n: 6, colors: [0], size: [2.4, 3.4], motion: 'rise', opacity: 0.75, dur: [20, 30] },
      { k: 'particles', shape: 'confetti', n: 10, colors: [1, 2, 3], size: [0.6, 1], motion: 'fall', opacity: 0.8 },
    ],
    palettes: {
      dark: pal({ bg: '#0b1430', bg2: '#070d20', glow: '#f5d27a', title: '#f8e3a3', sub: '#f5d27a', head: '#f8e3a3', ink: '#eef1fb', price: '#ffffff', accent: '#e5c062', band: ['#7a5f16', '#1b2550'], bandInk: '#ffffff', bandHead: '#ffe9a8', deco: ['#e2e8f0', '#f5d27a', '#60a5fa', '#f472b6'] }),
      light: pal({ bg: '#fbfaf6', bg2: '#eef0f7', title: '#1b2550', sub: '#7a5f16', head: '#1b2550', ink: '#141a33', price: '#1b2550', accent: '#b8902f', band: ['#1b2550', '#7a5f16'], bandInk: '#ffffff', bandHead: '#ffe9a8', deco: ['#1b2550', '#d4af37', '#60a5fa', '#f472b6'] }),
    },
  },
  {
    key: 'kupala', name: 'Ивана Купала', note: 'Венок и искры костра', group: 'holiday', native: 'dark',
    holiday: { window: { from: '07-06', to: '07-07' }, dates: '6–7 июля' },
    style: { title: { ...F('Monomakh', 400), upper: false, size: 9 }, head: { ...F('Kurale', 400), upper: true, spacing: 0.06 }, mark: 'daisy', rule: 'line', band: 'round' },
    deco: [
      { k: 'prop', name: 'wreath', at: 'tr', x: 3, y: 1, w: 22, anim: 'bob', dur: 4 },
      { k: 'particles', shape: 'spark', n: 10, colors: [4, 1], size: [0.5, 1], motion: 'rise', opacity: 0.85, dur: [10, 16] },
    ],
    palettes: {
      dark: pal({ bg: '#0b1d1a', bg2: '#061210', glow: '#ff9f43', title: '#ffd479', sub: '#ff9f43', head: '#ffd479', ink: '#eefaf5', price: '#ffffff', accent: '#ff9f43', band: ['#9a3412', '#14532d'], bandInk: '#ffffff', bandHead: '#ffe08a', deco: ['#ff6b6b', '#ffd43b', '#74c0fc', '#2b8a3e', '#ff9f43'] }),
      light: pal({ bg: '#f4fbf2', bg2: '#e3f3df', title: '#1d5c2e', sub: '#9a3412', head: '#1d5c2e', ink: '#10291a', price: '#9a3412', accent: '#e8590c', band: ['#1d5c2e', '#9a3412'], bandInk: '#ffffff', bandHead: '#ffe08a', deco: ['#e03131', '#f08c00', '#1c7ed6', '#2b8a3e', '#e8590c'] }),
    },
  },
  {
    key: 'family', name: 'День семьи', note: 'Ромашки — 8 июля', group: 'holiday', native: 'light',
    holiday: { window: { from: '07-08', to: '07-08' }, dates: '8 июля' },
    style: { title: { ...F('Bad Script', 400), upper: false, size: 9 }, head: { ...F('Comfortaa', 700), upper: true, spacing: 0.06 }, mark: 'daisy', rule: 'line', band: 'pill' },
    deco: [
      { k: 'prop', name: 'daisies', at: 'band-l', x: 0, y: 0.9, w: 18 },
      { k: 'prop', name: 'daisies', at: 'band-r', x: 0, y: 0.9, w: 14, flip: true },
      { k: 'particles', shape: 'heart', n: 4, colors: [2], size: [1.6, 2.6], motion: 'float', opacity: 0.4 },
    ],
    palettes: {
      light: pal({ bg: '#f7fbff', bg2: '#eaf4ff', title: '#1f5f8b', sub: '#8a6500', head: '#1f5f8b', ink: '#13293d', price: '#1f5f8b', accent: '#e0a800', band: ['#1f5f8b', '#2f7d4a'], bandInk: '#ffffff', bandHead: '#ffe58a', deco: ['#ffffff', '#f5c518', '#ff8fa3', '#4caf50'] }),
      dark: pal({ bg: '#0f2236', bg2: '#0a1726', glow: '#f5c518', title: '#ffe58a', sub: '#ffd43b', head: '#ffe58a', ink: '#eef6ff', price: '#ffffff', accent: '#f5c518', band: ['#1f5f8b', '#2f7d4a'], bandInk: '#ffffff', bandHead: '#ffe58a', deco: ['#ffffff', '#f5c518', '#ff8fa3', '#4caf50'] }),
    },
  },
  {
    key: 'knowledge', name: 'День знаний', note: 'Шары, книги, звонок', group: 'holiday', native: 'light',
    holiday: { window: { from: '08-29', to: '09-01' }, dates: '29 августа – 1 сентября' },
    style: { title: { ...F('Amatic SC', 700), size: 10, spacing: 0.04 }, head: { ...F('Rubik', 700), upper: true, spacing: 0.04 }, mark: 'star', rule: 'dashed', band: 'round' },
    deco: [
      { k: 'particles', shape: 'balloon', n: 6, colors: [0, 1, 2, 3], size: [2.4, 3.4], motion: 'rise', opacity: 0.8, dur: [24, 34] },
      { k: 'prop', name: 'books', at: 'band-r', x: 0.03, y: 0.9, w: 18 },
      { k: 'prop', name: 'bell', at: 'tr', x: 5, y: 2, w: 9, anim: 'sway', dur: 1.6 },
    ],
    palettes: {
      light: pal({ bg: '#fbfaf5', bg2: '#f0eee4', title: '#b91c1c', sub: '#1d4ed8', head: '#1d4ed8', ink: '#1b1f2b', price: '#b91c1c', accent: '#f59e0b', band: ['#1d4ed8', '#b91c1c'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#ef4444', '#3b82f6', '#f59e0b', '#22c55e'] }),
      dark: pal({ bg: '#102a43', bg2: '#0a1d30', glow: '#fbbf24', title: '#fde68a', sub: '#93c5fd', head: '#fde68a', ink: '#eef4fb', price: '#ffffff', accent: '#fbbf24', band: ['#1d4ed8', '#b91c1c'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#ef4444', '#3b82f6', '#f59e0b', '#22c55e'] }),
    },
  },
  {
    key: 'oktoberfest', name: 'Октоберфест', note: 'Ромбы, флажки, кружки и брецели', group: 'holiday', native: 'light',
    holiday: { window: { from: '09-19', to: '10-04' }, dates: '19 сентября – 4 октября' },
    style: { title: { ...F('Yanone Kaffeesatz', 700), size: 9, spacing: 0.06 }, head: { ...F('Yanone Kaffeesatz', 700), upper: true, spacing: 0.06 }, mark: 'diamond', rule: 'double', band: 'square' },
    deco: [
      { k: 'prop', name: 'bunting', at: 'tl', x: 0, y: 0, w: 180, h: 5 },
      { k: 'prop', name: 'mug', at: 'band-r', x: 0.03, y: 0.9, w: 9 },
      { k: 'prop', name: 'pretzel', at: 'band-l', x: 0, y: 0.7, w: 11 },
    ],
    palettes: {
      light: pal({ bg: '#fbf6ea', bg2: '#f1e6cc', title: '#1e5aa8', sub: '#7a5a10', head: '#1e5aa8', ink: '#2a1d10', price: '#1e5aa8', accent: '#1e5aa8', band: ['#1e5aa8', '#6b3e12'], bandInk: '#ffffff', bandHead: '#ffe08a', deco: ['#1e5aa8', '#ffffff', '#e8a317', '#8a5a1e', '#9ca3af'] }),
      dark: pal({ bg: '#1d140b', bg2: '#140d06', glow: '#e8a317', title: '#ffd66b', sub: '#8fb8ff', head: '#ffd66b', ink: '#f8ecd6', price: '#ffd66b', accent: '#e8a317', band: ['#1e5aa8', '#6b3e12'], bandInk: '#ffffff', bandHead: '#ffe08a', deco: ['#3b7dd8', '#ffffff', '#e8a317', '#b07a32', '#9ca3af'] }),
    },
  },
  {
    key: 'unity', name: 'День народного единства', note: 'Триколор и осенние листья', group: 'holiday', native: 'dark',
    holiday: { window: { from: '11-02', to: '11-04' }, dates: '2–4 ноября' },
    style: { title: { ...F('Prata', 400), spacing: 0.1, size: 7.2 }, head: { ...F('Philosopher', 700), upper: true, spacing: 0.08 }, mark: 'star', rule: 'double', band: 'square' },
    deco: [
      { k: 'pattern', name: 'stars', size: 20, opacity: 0.06, color: 2 },
      { k: 'prop', name: 'flag', at: 'tr', x: 4, y: 2, w: 18 },
      { k: 'particles', shape: 'leaf', n: 6, colors: [3, 2], size: [1.4, 2.4], motion: 'fall', opacity: 0.6 },
    ],
    palettes: {
      dark: pal({ bg: '#0b1430', bg2: '#070d20', glow: '#d4af37', title: '#f2dca2', sub: '#d4af37', head: '#f2dca2', ink: '#eef1fb', price: '#ffffff', accent: '#d4af37', band: ['#1d4fd8', '#a3171f'], bandInk: '#ffffff', bandHead: '#ffe9a8', deco: ['#1d4fd8', '#e03a2e', '#d4af37', '#d97706'] }),
      light: pal({ bg: '#f8f7f3', bg2: '#eceae2', title: '#0039a6', sub: '#7a5f16', head: '#0039a6', ink: '#141b2d', price: '#a3171f', accent: '#a3171f', band: ['#0039a6', '#a3171f'], bandInk: '#ffffff', bandHead: '#ffe9a8', deco: ['#0039a6', '#d52b1e', '#b8902f', '#d97706'] }),
    },
  },
  {
    key: 'mother', name: 'День матери', note: 'Тюльпаны и сердца', group: 'holiday', native: 'light',
    holiday: { window: { rule: 'mother' }, dates: 'последнее воскресенье ноября и два дня до него' },
    style: { title: { ...F('Lora', 700, true), upper: false, size: 8.6 }, head: { ...F('Comfortaa', 700), upper: true, spacing: 0.08 }, mark: 'heart', rule: 'line', band: 'pill' },
    deco: [
      { k: 'prop', name: 'tulips', at: 'band-l', x: 0, y: 0.85, w: 16 },
      { k: 'particles', shape: 'heart', n: 5, colors: [1, 2], size: [1.4, 2.4], motion: 'float', opacity: 0.4 },
    ],
    palettes: {
      light: pal({ bg: '#fff7f5', bg2: '#fdecea', title: '#9f1239', sub: '#be123c', head: '#9f1239', ink: '#3a1418', price: '#9f1239', accent: '#e11d48', band: ['#9f1239', '#7c2d12'], bandInk: '#ffffff', bandHead: '#ffe4e6', deco: ['#f43f5e', '#fb7185', '#fda4af', '#65a30d'] }),
      dark: pal({ bg: '#26101a', bg2: '#180a11', glow: '#fb7185', title: '#ffe4e6', sub: '#fda4af', head: '#fecdd3', ink: '#fff1f2', price: '#ffffff', accent: '#fb7185', band: ['#9f1239', '#4c0519'], bandInk: '#ffffff', bandHead: '#ffe4e6', deco: ['#f43f5e', '#fb7185', '#fda4af', '#65a30d'] }),
    },
  },
]
