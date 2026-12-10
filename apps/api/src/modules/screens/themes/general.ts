/**
 * Общие темы экрана меню (на любой день). У каждой — светлый и тёмный вид.
 * Шрифты — только с кириллицей (проверено по Google Fonts 2026-12-10).
 */
import type { Font, Palette, ThemeDef } from './types.js'

export const F = (family: string, weight: number, italic = false): Font => (italic ? { family, weight, italic } : { family, weight })

type PalIn = Omit<Palette, 'bg2' | 'glow' | 'title' | 'sub' | 'head' | 'price' | 'bandHead' | 'bandPrice' | 'brand'> &
  Partial<Pick<Palette, 'bg2' | 'glow' | 'title' | 'sub' | 'head' | 'price' | 'bandHead' | 'bandPrice' | 'brand'>>

/** Фирменный фиолетовый Титана — цвет логотипа (крылатая «Т», #7C5AF0). */
export const TITAN = '#7c5af0'

/** Палитра с разумными умолчаниями: заголовки — акцентом, цены — цветом текста, логотип — фирменным. */
export const pal = (p: PalIn): Palette => ({
  brand: TITAN,
  bg2: p.bg,
  glow: null,
  title: p.ink,
  sub: p.accent,
  head: p.accent,
  price: p.ink,
  bandHead: p.bandInk,
  bandPrice: p.bandInk,
  ...p,
})

export const GENERAL: ThemeDef[] = [
  {
    key: 'city', name: 'Город засыпает', note: 'Ночной город и луна: «просыпается мафия»', group: 'general', native: 'dark',
    style: { title: { ...F('Unbounded', 700), size: 6.4, spacing: 0.02 }, head: { ...F('Montserrat', 700), upper: true, spacing: 0.12 }, mark: 'star', rule: 'fade', band: 'round' },
    deco: [
      { k: 'glow', x: 80, y: 6, size: 70, color: 3, alpha: 0.22 },
      { k: 'particles', shape: 'dot', n: 14, colors: [2], size: [0.25, 0.55], motion: 'twinkle', opacity: 0.8 },
      { k: 'prop', name: 'moonc', at: 'tr', x: 14, y: 0.5, w: 8, colors: [2], anim: 'bob', dur: 9 },
      { k: 'prop', name: 'skyline', at: 'band-c', x: 0, y: 0.95, w: 100, colors: [0, 1] },
    ],
    palettes: {
      dark: pal({ bg: '#0b0a1f', bg2: '#171238', glow: '#7c5af0', title: '#ffffff', sub: '#b9a6ff', head: '#c9b8ff', ink: '#ecebfa', price: '#ffffff', accent: '#a78bfa', band: ['#6a4ad6', '#221b4f'], bandInk: '#ffffff', bandHead: '#ffd88a', deco: ['#2a2263', '#ffd27a', '#ece8ff', '#7c5af0'] }),
      light: pal({ bg: '#f3f0ff', bg2: '#e2d9ff', glow: '#ffc56b', title: '#1e1446', sub: '#5b3fd0', head: '#4c2fc4', ink: '#1c1733', price: '#1e1446', accent: '#6a4ad6', band: ['#4c2fc4', '#1e1446'], bandInk: '#ffffff', bandHead: '#ffd88a', deco: ['#c9bbff', '#ffffff', '#ffb547', '#7c5af0'] }),
    },
  },
  {
    key: 'don', name: 'Дон', note: 'Корона, роза и золото на чёрном', group: 'general', native: 'dark',
    style: { title: { ...F('Cormorant Garamond', 700, true), upper: false, size: 9.4 }, head: { ...F('Cormorant Garamond', 700), upper: true, spacing: 0.16 }, mark: 'diamond', rule: 'double', band: 'square' },
    deco: [
      { k: 'pattern', name: 'diamonds', size: 9, opacity: 0.05, color: 1 },
      { k: 'prop', name: 'rose', at: 'tr', x: 14, y: -1, w: 8, rot: 24, colors: [0, 2, 3] },
      { k: 'particles', shape: 'petal', n: 7, colors: [0], size: [0.9, 1.6], motion: 'fall', opacity: 0.55, dur: [20, 32] },
    ],
    palettes: {
      dark: pal({ bg: '#0c0a0b', bg2: '#170f12', glow: '#8a1c2c', title: '#ecd29a', sub: '#c9a96a', head: '#ecd29a', ink: '#f3ece2', price: '#ecd29a', accent: '#c9a14a', band: ['#6a4ad6', '#2a1216'], bandInk: '#fff6ea', bandHead: '#ecd29a', bandPrice: '#ffffff', deco: ['#b3192e', '#c9a14a', '#2f5a2a', '#6e0f1c'] }),
      light: pal({ bg: '#f8f2e8', bg2: '#efe3d0', glow: '#e3b9a0', title: '#5a0f1a', sub: '#7a5d22', head: '#5a0f1a', ink: '#24161a', price: '#5a0f1a', accent: '#a8843a', band: ['#5a0f1a', '#24161a'], bandInk: '#fff6ea', bandHead: '#ecd29a', bandPrice: '#ffffff', deco: ['#b3192e', '#a8843a', '#2f5a2a', '#6e0f1c'] }),
    },
  },
  {
    key: 'roles', name: 'Карты ролей', note: 'Мафия, мирный, шериф — веер карт', group: 'general', native: 'dark',
    style: { title: { ...F('Russo One', 400), spacing: 0.06, size: 7.2 }, head: { ...F('Russo One', 400), upper: true, spacing: 0.08 }, mark: 'spade', rule: 'thick', band: 'round' },
    deco: [
      { k: 'pattern', name: 'diamonds', size: 6, opacity: 0.05, color: 3 },
      { k: 'prop', name: 'cards', at: 'tr', x: 14, y: 0, w: 13, rot: 8, colors: [0, 1, 2, 4] },
      { k: 'particles', shape: 'spade', n: 5, colors: [3], size: [1.2, 2], motion: 'float', opacity: 0.18 },
      { k: 'particles', shape: 'heart', n: 4, colors: [2], size: [1.2, 2], motion: 'float', opacity: 0.18 },
    ],
    palettes: {
      dark: pal({ bg: '#0f0c1c', bg2: '#1b1433', glow: '#7c5af0', title: '#ffffff', sub: '#c4b5fd', head: '#ffffff', ink: '#ece9f7', price: '#ffd166', accent: '#e23a4f', band: ['#6a4ad6', '#2a1f4d'], bandInk: '#ffffff', bandHead: '#ffd166', deco: ['#fbf8f2', '#14101f', '#d92b3f', '#a78bfa', '#e0a82a'] }),
      light: pal({ bg: '#f7f4ee', bg2: '#ece6da', glow: '#c4b5fd', title: '#14101f', sub: '#5b3fd0', head: '#14101f', ink: '#1d1828', price: '#b3192e', accent: '#c8243a', band: ['#14101f', '#b3192e'], bandInk: '#ffffff', bandHead: '#ffd166', deco: ['#ffffff', '#14101f', '#c8243a', '#7c5af0', '#c08a12'] }),
    },
  },
  {
    key: 'masks', name: 'Маскарад', note: 'Маска и перья: никто не знает, кто мафия', group: 'general', native: 'dark',
    style: { title: { ...F('Marck Script', 400), upper: false, size: 9.4 }, head: { ...F('Kurale', 400), upper: true, spacing: 0.1 }, mark: 'diamond', rule: 'fade', band: 'round' },
    deco: [
      { k: 'glow', x: 85, y: 4, size: 60, color: 2, alpha: 0.24 },
      { k: 'prop', name: 'mask', at: 'tr', x: 14, y: 1, w: 15, rot: -10, colors: [0, 1, 2], anim: 'bob', dur: 7 },
      { k: 'particles', shape: 'sparkle', n: 9, colors: [1], size: [0.6, 1.3], motion: 'twinkle', opacity: 0.8 },
    ],
    palettes: {
      dark: pal({ bg: '#140a1c', bg2: '#22102e', glow: '#9a4dff', title: '#f3d58a', sub: '#d6b8ff', head: '#f3d58a', ink: '#f4ecfa', price: '#ffffff', accent: '#c79bff', band: ['#6a4ad6', '#3a1546'], bandInk: '#ffffff', bandHead: '#f3d58a', deco: ['#2a1238', '#e0b54a', '#9a4dff'] }),
      light: pal({ bg: '#faf3ff', bg2: '#efe0fb', glow: '#e0b54a', title: '#4a1a63', sub: '#7a5d22', head: '#4a1a63', ink: '#24142e', price: '#4a1a63', accent: '#8f43c9', band: ['#4a1a63', '#24142e'], bandInk: '#ffffff', bandHead: '#f3d58a', deco: ['#4a1a63', '#c09a2e', '#8f43c9'] }),
    },
  },
  {
    key: 'sheriff', name: 'Шериф', note: 'Звезда шерифа, дерево салуна', group: 'general', native: 'dark',
    style: { title: { ...F('Kelly Slab', 400), spacing: 0.1, size: 8 }, head: { ...F('Oswald', 600), upper: true, spacing: 0.12 }, mark: 'star', rule: 'dashed', band: 'square' },
    deco: [
      { k: 'pattern', name: 'wood', size: 30, opacity: 0.08, color: 1 },
      { k: 'prop', name: 'badge', at: 'tr', x: 14, y: 0.5, w: 9, rot: 12, colors: [0, 1], anim: 'pulse', dur: 4 },
    ],
    palettes: {
      dark: pal({ bg: '#1b120b', bg2: '#120b06', glow: '#e3a93b', title: '#f2c25a', sub: '#d9a04a', head: '#f2c25a', ink: '#f6e9d3', price: '#ffd88a', accent: '#d9a04a', band: ['#6a4ad6', '#3a2414'], bandInk: '#fff4e2', bandHead: '#f2c25a', bandPrice: '#ffffff', deco: ['#e8b23f', '#7a4a1c', '#f6e9d3'] }),
      light: pal({ bg: '#f2e4c8', bg2: '#e6d1a8', glow: '#f2c25a', title: '#4a2a10', sub: '#7a4a1c', head: '#4a2a10', ink: '#2a1a0c', price: '#4a2a10', accent: '#9a5a1c', band: ['#4a2a10', '#2a1a0c'], bandInk: '#fff4e2', bandHead: '#f2c25a', bandPrice: '#ffffff', deco: ['#d9a032', '#5a3414', '#2a1a0c'] }),
    },
  },
  {
    key: 'velvet', name: 'Бархат', note: 'Кулисы, луч прожектора, финал вечера', group: 'general', native: 'dark',
    style: { title: { ...F('Playfair Display', 900, true), upper: false, size: 8.4 }, head: { ...F('Montserrat', 600), upper: true, spacing: 0.16 }, mark: 'dot', rule: 'double', band: 'square' },
    deco: [
      { k: 'prop', name: 'spotlight', at: 'tl', x: 34, y: -2, w: 38, v: 'dark' },
      { k: 'prop', name: 'curtain', at: 'tl', x: -3, y: -1, w: 13, colors: [0, 1, 2] },
      { k: 'prop', name: 'curtain', at: 'tr', x: -3, y: -1, w: 13, flip: true, colors: [0, 1, 2] },
    ],
    palettes: {
      dark: pal({ bg: '#12060a', bg2: '#1e0a12', glow: '#c2304a', title: '#ffe2b0', sub: '#e7b77a', head: '#ffe2b0', ink: '#f7ecee', price: '#ffd28a', accent: '#d4a24c', band: ['#6a4ad6', '#4a0f1e'], bandInk: '#ffffff', bandHead: '#ffe2b0', deco: ['#7a0f24', '#a8243c', '#d4a24c'] }),
      light: pal({ bg: '#fbf4ef', bg2: '#f2e2da', glow: '#e7b77a', title: '#6a0f22', sub: '#8a5a1c', head: '#6a0f22', ink: '#2a1418', price: '#6a0f22', accent: '#a8763a', band: ['#6a0f22', '#2a1418'], bandInk: '#ffffff', bandHead: '#ffe2b0', deco: ['#8f1c30', '#b8344c', '#c89436'] }),
    },
  },
  {
    key: 'tournament', name: 'Турнир', note: 'Лавры, кубок и рейтинг игроков', group: 'general', native: 'dark',
    style: { title: { ...F('Tektur', 800), spacing: 0.04, size: 7 }, head: { ...F('Tektur', 700), upper: true, spacing: 0.08 }, mark: 'star', rule: 'thick', band: 'square' },
    deco: [
      { k: 'pattern', name: 'grid', size: 8, opacity: 0.05 },
      { k: 'glow', x: 84, y: 5, size: 60, color: 0, alpha: 0.2 },
      { k: 'prop', name: 'trophy', at: 'tr', x: 14, y: 0.5, w: 8, colors: [0, 2, 3], anim: 'pulse', dur: 5 },
      { k: 'particles', shape: 'confetti', n: 10, colors: [0, 1], size: [0.6, 1.2], motion: 'fall', opacity: 0.6 },
    ],
    palettes: {
      dark: pal({ bg: '#0b0d1a', bg2: '#12152a', glow: '#e7b83a', title: '#ffffff', sub: '#e7b83a', head: '#f5cc55', ink: '#eaeef8', price: '#f5cc55', accent: '#e7b83a', band: ['#6a4ad6', '#1d2340'], bandInk: '#ffffff', bandHead: '#f5cc55', deco: ['#f0c03f', '#a78bfa', '#7a5a10', '#3a2c0a'] }),
      light: pal({ bg: '#f5f6fb', bg2: '#e6e9f4', glow: '#f5cc55', title: '#12152a', sub: '#8a6410', head: '#12152a', ink: '#151a2e', price: '#5b3fd0', accent: '#c08a12', band: ['#12152a', '#3a2f86'], bandInk: '#ffffff', bandHead: '#f5cc55', deco: ['#d9a420', '#7c5af0', '#7a5a10', '#3a2c0a'] }),
    },
  },
  {
    key: 'elbrus', name: 'Эльбрус', note: 'Двуглавая вершина над Нальчиком', group: 'general', native: 'dark',
    style: { title: { ...F('Philosopher', 700), spacing: 0.08, size: 7.8 }, head: { ...F('Philosopher', 700), upper: true, spacing: 0.08 }, mark: 'flake', rule: 'fade', band: 'round' },
    deco: [
      { k: 'glow', x: 70, y: 0, size: 90, color: 2, alpha: 0.18 },
      { k: 'particles', shape: 'dot', n: 10, colors: [1], size: [0.25, 0.5], motion: 'fall', opacity: 0.6 },
      { k: 'prop', name: 'elbrus', at: 'band-c', x: 0, y: 0.9, w: 100, colors: [0, 1] },
    ],
    palettes: {
      dark: pal({ bg: '#0a1426', bg2: '#141a3a', glow: '#7c5af0', title: '#ffffff', sub: '#a9c6ff', head: '#cfe0ff', ink: '#eaf1ff', price: '#ffffff', accent: '#8fb5ff', band: ['#6a4ad6', '#1d2b52'], bandInk: '#ffffff', bandHead: '#d6e6ff', deco: ['#2a3566', '#f1f5ff', '#7c5af0'] }),
      light: pal({ bg: '#eef4fb', bg2: '#dbe6f6', glow: '#c4b5fd', title: '#13284d', sub: '#2f5aa8', head: '#13284d', ink: '#101b33', price: '#13284d', accent: '#2f6fc4', band: ['#13284d', '#2f4f8a'], bandInk: '#ffffff', bandHead: '#d6e6ff', deco: ['#a9bde0', '#ffffff', '#7c5af0'] }),
    },
  },
  {
    key: 'hookah', name: 'Кальянная', note: 'Дымка, угли и мягкий свет', group: 'general', native: 'dark',
    style: { title: { ...F('Pattaya', 400), upper: false, size: 8.6 }, head: { ...F('Nunito', 800), upper: true, spacing: 0.08 }, mark: 'dot', rule: 'dotted', band: 'pill' },
    deco: [
      { k: 'glow', x: 20, y: 90, size: 80, color: 2, alpha: 0.16 },
      { k: 'prop', name: 'smoke', at: 'tr', x: 11, y: -3, w: 16, opacity: 0.5, anim: 'drift', dur: 14 },
      { k: 'prop', name: 'hookah', at: 'tr', x: 15, y: 0.5, w: 6, colors: [0, 1, 2, 3] },
      { k: 'particles', shape: 'spark', n: 8, colors: [2], size: [0.4, 0.8], motion: 'rise', opacity: 0.7, dur: [10, 18] },
    ],
    palettes: {
      dark: pal({ bg: '#0e1214', bg2: '#151a1f', glow: '#ff8a3d', title: '#ffd0a8', sub: '#b9a6ff', head: '#ffc48a', ink: '#eef0f2', price: '#ffffff', accent: '#ff8a3d', band: ['#6a4ad6', '#232a31'], bandInk: '#ffffff', bandHead: '#ffc48a', deco: ['#c0c6cc', '#7c5af0', '#ff7a2a', '#a78bfa'] }),
      light: pal({ bg: '#f4f2ef', bg2: '#e8e3dc', glow: '#ffc48a', title: '#3a1f0f', sub: '#5b3fd0', head: '#7a3410', ink: '#1f1a16', price: '#3a1f0f', accent: '#c4561c', band: ['#3a1f0f', '#4a3f8a'], bandInk: '#ffffff', bandHead: '#ffc48a', deco: ['#6b7178', '#7c5af0', '#e0601c', '#7c5af0'] }),
    },
  },
  {
    key: 'noir', name: 'Нуар', note: 'Чёрно-белое кино: жалюзи и дым', group: 'general', native: 'dark',
    style: { title: { ...F('Playfair Display', 700, true), spacing: 0.04 }, head: { ...F('Oswald', 600), upper: true, spacing: 0.12 }, rule: 'line', band: 'square' },
    deco: [
      { k: 'pattern', name: 'blinds', size: 14, opacity: 0.05 },
      { k: 'prop', name: 'spotlight', at: 'tl', x: 24, y: -4, w: 50, opacity: 0.9, v: 'dark' },
      { k: 'prop', name: 'smoke', at: 'tr', x: 6, y: 0, w: 12, opacity: 0.55, anim: 'bob', dur: 5 },
    ],
    palettes: {
      dark: pal({ bg: '#0d0d0f', bg2: '#18181b', glow: '#ffffff', title: '#f5f5f4', sub: '#a8a29e', head: '#f5f5f4', ink: '#e7e5e4', price: '#ffffff', accent: '#dc2626', band: ['#b91c1c', '#1f1f23'], bandInk: '#ffffff', deco: ['#ffffff', '#a8a29e'] }),
      light: pal({ bg: '#f4f1ea', bg2: '#e7e2d8', title: '#111111', sub: '#57534e', head: '#111111', ink: '#1c1917', price: '#000000', accent: '#b91c1c', band: ['#b91c1c', '#111111'], bandInk: '#ffffff', deco: ['#000000', '#57534e'] }),
    },
  },
  {
    key: 'casino', name: 'Казино', note: 'Зелёное сукно, рулетка, золото', group: 'general', native: 'dark',
    style: { title: { ...F('Yeseva One', 400), spacing: 0.06 }, head: { ...F('Playfair Display', 700), upper: true, spacing: 0.08 }, mark: 'spade', rule: 'double', band: 'outline' },
    deco: [
      { k: 'pattern', name: 'diamonds', size: 6, opacity: 0.08 },
      { k: 'prop', name: 'roulette', at: 'tr', x: -9, y: -9, w: 32, opacity: 0.55, anim: 'spin', dur: 90 },
      { k: 'prop', name: 'chips', at: 'band-r', x: 0.02, y: 0.6, w: 16 },
      { k: 'particles', shape: 'diamond', n: 3, colors: [1], size: [2, 3.2], motion: 'float', opacity: 0.16 },
      { k: 'particles', shape: 'club', n: 3, colors: [0], size: [2, 3.2], motion: 'float', opacity: 0.14 },
    ],
    palettes: {
      dark: pal({ bg: '#0b3d2e', bg2: '#062419', glow: '#f5d27a', title: '#f5d27a', sub: '#d4b26a', head: '#f5d27a', ink: '#ecfdf5', price: '#fde68a', accent: '#d4af37', band: ['#7f1d1d', '#0f2a20'], bandInk: '#fff7e0', bandHead: '#f5d27a', bandPrice: '#fde68a', deco: ['#d4af37', '#b91c1c', '#0b3d2e', '#f5d27a'] }),
      light: pal({ bg: '#f6f1e3', bg2: '#ebe3cf', glow: '#d4af37', title: '#0b5d43', sub: '#7a5f16', head: '#0b5d43', ink: '#1f2a24', price: '#7f1d1d', accent: '#b08d2a', band: ['#0b5d43', '#7f1d1d'], bandInk: '#fffaf0', bandHead: '#f5d27a', bandPrice: '#ffffff', deco: ['#b08d2a', '#7f1d1d', '#0b5d43', '#e9d9a6'] }),
    },
  },
  {
    key: 'chess', name: 'Шахматы', note: 'Доска, фигуры, слоновая кость', group: 'general', native: 'dark',
    style: { title: { ...F('Cormorant Garamond', 700), spacing: 0.12 }, head: { ...F('Cormorant Garamond', 700), upper: true, spacing: 0.1 }, rule: 'line', band: 'square' },
    deco: [
      { k: 'pattern', name: 'checker', size: 10, opacity: 0.05 },
      { k: 'prop', name: 'king', at: 'tr', x: 5, y: -2, w: 10, opacity: 0.22 },
      { k: 'prop', name: 'knight', at: 'band-r', x: 0.02, y: 0.75, w: 8 },
      { k: 'prop', name: 'rook', at: 'band-l', x: 0, y: 0.7, w: 6 },
    ],
    palettes: {
      dark: pal({ bg: '#1c1b19', bg2: '#121110', glow: '#f0e6d2', title: '#f0e6d2', sub: '#b8ab92', head: '#f0e6d2', ink: '#e8e2d6', price: '#ffffff', accent: '#c8a96a', band: ['#3a352d', '#26231f'], bandInk: '#f0e6d2', bandHead: '#d8bd84', deco: ['#f0e6d2', '#1c1b19'] }),
      light: pal({ bg: '#f3ede1', bg2: '#e6dccb', title: '#1a1816', sub: '#6b5d48', head: '#1a1816', ink: '#24211c', price: '#000000', accent: '#8b6b2e', band: ['#1a1816', '#3a352d'], bandInk: '#f3ede1', bandHead: '#e0c58a', bandPrice: '#ffffff', deco: ['#1a1816', '#f3ede1'] }),
    },
  },
  {
    key: 'sicily', name: 'Сицилия', note: 'Лимоны и синяя майолика', group: 'general', native: 'light',
    style: { title: { ...F('Playfair Display', 700, true), upper: false, size: 8 }, head: { ...F('Montserrat', 700), upper: true, spacing: 0.1 }, rule: 'dotted', band: 'round' },
    deco: [
      { k: 'pattern', name: 'tiles', size: 16, opacity: 0.07, color: 2 },
      { k: 'prop', name: 'lemons', at: 'tr', x: -2, y: -2, w: 26 },
    ],
    palettes: {
      light: pal({ bg: '#fbf8f0', bg2: '#f3ecd9', glow: '#ffe066', title: '#1d4e89', sub: '#8a6400', head: '#1d4e89', ink: '#1e2a3a', price: '#1d4e89', accent: '#e0a800', band: ['#1d4e89', '#2a64a3'], bandInk: '#ffffff', bandHead: '#ffe066', deco: ['#ffd23f', '#f2b705', '#1d4e89', '#4c8c2b'] }),
      dark: pal({ bg: '#0d1b2e', bg2: '#0a1423', glow: '#2f6fb3', title: '#ffe066', sub: '#8fb8e8', head: '#ffe066', ink: '#e8eef7', price: '#ffd23f', accent: '#f2b705', band: ['#1d4e89', '#163d6c'], bandInk: '#ffffff', bandHead: '#ffe066', bandPrice: '#ffe066', deco: ['#ffd23f', '#f2b705', '#8fb8e8', '#4c8c2b'] }),
    },
  },
  {
    key: 'detective', name: 'Детектив', note: 'Лупа, отпечатки, настольная лампа', group: 'general', native: 'dark',
    style: { title: { ...F('Kelly Slab', 400), spacing: 0.06, size: 7.6 }, head: { ...F('IBM Plex Mono', 600), upper: true, spacing: 0.04 }, body: { family: 'IBM Plex Mono', nm: 400, pr: 600 }, rule: 'dashed', band: 'square' },
    deco: [
      { k: 'pattern', name: 'dots', size: 4, opacity: 0.06, color: 1 },
      { k: 'prop', name: 'magnifier', at: 'tr', x: 4, y: 1, w: 15, rot: -18, opacity: 0.7 },
      { k: 'prop', name: 'fingerprint', at: 'tr', x: 24, y: 2, w: 7, rot: 14, opacity: 0.25 },
    ],
    palettes: {
      dark: pal({ bg: '#10181b', bg2: '#0a0f11', glow: '#f4b860', title: '#f4d6a0', sub: '#9fb3b8', head: '#f4b860', ink: '#e2e8ea', price: '#ffd28a', accent: '#f4b860', band: ['#7a3b1d', '#22313a'], bandInk: '#fdf2e2', bandHead: '#f4b860', bandPrice: '#ffd28a', deco: ['#f4b860', '#9fb3b8', '#e2e8ea'] }),
      light: pal({ bg: '#efe6d2', bg2: '#e2d5b9', title: '#2b2118', sub: '#6e5b43', head: '#7a3b1d', ink: '#2b2118', price: '#111111', accent: '#7a3b1d', band: ['#2b2118', '#4a3a2a'], bandInk: '#f6ecd8', bandHead: '#f4b860', bandPrice: '#ffffff', deco: ['#2b2118', '#7a3b1d', '#ffffff'] }),
    },
  },
  {
    key: 'marble', name: 'Мрамор', note: 'Мрамор, золото, тишина', group: 'general', native: 'dark',
    style: { title: { ...F('Prata', 400), spacing: 0.2, size: 7 }, head: { ...F('Prata', 400), upper: true, spacing: 0.14 }, mark: 'diamond', rule: 'double', band: 'square' },
    deco: [{ k: 'pattern', name: 'marble', size: 70, opacity: 0.12 }],
    palettes: {
      dark: pal({ bg: '#141414', bg2: '#0a0a0a', title: '#e8d3a2', sub: '#bfa774', head: '#e8d3a2', ink: '#f1ede4', price: '#e8d3a2', accent: '#c9a95c', band: ['#1d1d1d', '#262626'], bandInk: '#f1ede4', bandHead: '#e8d3a2', bandPrice: '#e8d3a2', deco: ['#ffffff', '#c9a95c'] }),
      light: pal({ bg: '#f7f6f3', bg2: '#ebe8e2', title: '#1b1b1b', sub: '#7a6431', head: '#1b1b1b', ink: '#26241f', price: '#6f5a2b', accent: '#a8873e', band: ['#1b1b1b', '#2c2a26'], bandInk: '#f7f6f3', bandHead: '#e0c27e', bandPrice: '#e0c27e', deco: ['#6b6b6b', '#a8873e'] }),
    },
  },
  {
    key: 'chalk', name: 'Меловая доска', note: 'Меню мелом от руки', group: 'general', native: 'dark',
    style: { title: { ...F('Neucha', 400), upper: false, size: 9, spacing: 0.02 }, head: { ...F('Neucha', 400), upper: true, spacing: 0.04 }, body: { family: 'Neucha', nm: 400, pr: 400 }, mark: 'star', rule: 'dashed', band: 'square' },
    deco: [
      { k: 'pattern', name: 'chalk', size: 40, opacity: 0.05 },
      { k: 'prop', name: 'doodles', at: 'tr', x: 3, y: 1, w: 20, opacity: 0.55 },
    ],
    palettes: {
      dark: pal({ bg: '#263a33', bg2: '#1d2d27', title: '#ffffff', sub: '#f9e79f', head: '#f9e79f', ink: '#f4f4f0', price: '#ffffff', accent: '#f9e79f', band: ['#3b5a4f', '#30493f'], bandInk: '#ffffff', bandHead: '#f9e79f', deco: ['#ffffff', '#f9e79f'] }),
      light: pal({ bg: '#fbfbf8', bg2: '#eef0ee', title: '#1d4ed8', sub: '#b91c1c', head: '#b91c1c', ink: '#1f2937', price: '#1d4ed8', accent: '#b91c1c', band: ['#1d4ed8', '#1e3a8a'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#1d4ed8', '#b91c1c'] }),
    },
  },
  {
    key: 'coffee', name: 'Кофейня', note: 'Зёрна, пенка и пар над чашкой', group: 'general', native: 'dark',
    style: { title: { ...F('Pacifico', 400), upper: false, size: 7.6, spacing: 0 }, head: { ...F('Comfortaa', 700), upper: true, spacing: 0.06 }, mark: 'bean', rule: 'dotted', band: 'pill' },
    deco: [
      { k: 'particles', shape: 'bean', n: 6, colors: [0, 1], size: [1.6, 2.6], motion: 'float', opacity: 0.35 },
      { k: 'prop', name: 'cup', at: 'tr', x: 4, y: 0.5, w: 14 },
    ],
    palettes: {
      dark: pal({ bg: '#1f140e', bg2: '#140d09', glow: '#c8915a', title: '#f3dcc0', sub: '#c8915a', head: '#e2b07a', ink: '#f3e7d9', price: '#ffd9a8', accent: '#c8915a', band: ['#6f4325', '#3b2416'], bandInk: '#fff3e3', bandHead: '#f3c98e', bandPrice: '#ffffff', deco: ['#a0683c', '#6f4325', '#3b2416', '#f3e7d9'] }),
      light: pal({ bg: '#f5ece0', bg2: '#eadbc6', title: '#4a2c1a', sub: '#7a4d2b', head: '#6f4325', ink: '#2e1d12', price: '#4a2c1a', accent: '#a0683c', band: ['#4a2c1a', '#6f4325'], bandInk: '#fff3e3', bandHead: '#f3c98e', bandPrice: '#ffffff', deco: ['#6f4325', '#4a2c1a', '#d9b58c', '#a0683c'] }),
    },
  },
  {
    key: 'wine', name: 'Винная карта', note: 'Бордо, золото, гроздь винограда', group: 'general', native: 'dark',
    style: { title: { ...F('Cormorant Garamond', 700, true), upper: false, size: 9 }, head: { ...F('Cormorant Garamond', 700), upper: true, spacing: 0.14 }, mark: 'dot', rule: 'fade', band: 'square' },
    deco: [
      { k: 'prop', name: 'grapes', at: 'tr', x: 2, y: -2, w: 20 },
      { k: 'particles', shape: 'bokeh', n: 7, colors: [2], size: [2, 5], motion: 'twinkle', opacity: 0.25 },
    ],
    palettes: {
      dark: pal({ bg: '#22070f', bg2: '#14040a', glow: '#b4385a', title: '#f1d9a8', sub: '#d9a7b4', head: '#f1d9a8', ink: '#f7e9ec', price: '#f1d9a8', accent: '#c9a14a', band: ['#6b1028', '#3d0a18'], bandInk: '#fff2f4', bandHead: '#f1d9a8', bandPrice: '#ffffff', deco: ['#8e1b3a', '#6b1028', '#c9a14a', '#4d6b2f'] }),
      light: pal({ bg: '#f8f1e7', bg2: '#efe2d1', title: '#6b1028', sub: '#7a5d22', head: '#6b1028', ink: '#2a1418', price: '#6b1028', accent: '#a8843a', band: ['#6b1028', '#4a0b1c'], bandInk: '#fff2f4', bandHead: '#f1d9a8', bandPrice: '#ffffff', deco: ['#8e1b3a', '#6b1028', '#a8843a', '#4d6b2f'] }),
    },
  },
  {
    key: 'jazz', name: 'Джаз', note: 'Саксофон, ноты, луч прожектора', group: 'general', native: 'dark',
    style: { title: { ...F('Yeseva One', 400), spacing: 0.08, size: 7.6 }, head: { ...F('Oswald', 600), upper: true, spacing: 0.14 }, mark: 'note', rule: 'line', band: 'round' },
    deco: [
      { k: 'prop', name: 'spotlight', at: 'tl', x: 30, y: -2, w: 40, v: 'dark' },
      { k: 'particles', shape: 'note', n: 7, colors: [0, 1], size: [2, 3.4], motion: 'rise', opacity: 0.45, dur: [18, 30] },
      { k: 'prop', name: 'sax', at: 'tr', x: 4, y: 1, w: 9, rot: 14, opacity: 0.85 },
    ],
    palettes: {
      dark: pal({ bg: '#0b1026', bg2: '#070a18', glow: '#e0a83a', title: '#f3c969', sub: '#e0a83a', head: '#f3c969', ink: '#e9ecf8', price: '#ffffff', accent: '#e0a83a', band: ['#a3242f', '#1a2147'], bandInk: '#ffffff', bandHead: '#f3c969', deco: ['#e0a83a', '#f3c969', '#a3242f'] }),
      light: pal({ bg: '#f6efe0', bg2: '#ece1c9', title: '#1a2147', sub: '#a3242f', head: '#1a2147', ink: '#1d2233', price: '#a3242f', accent: '#b8862a', band: ['#1a2147', '#a3242f'], bandInk: '#ffffff', bandHead: '#f3c969', deco: ['#b8862a', '#1a2147', '#a3242f'] }),
    },
  },
  {
    key: 'minimal', name: 'Минимализм', note: 'Только меню: шрифт и воздух', group: 'general', native: 'dark',
    style: { title: { ...F('Manrope', 800), spacing: -0.02, size: 7 }, head: { ...F('Manrope', 700) }, body: { family: 'Manrope', nm: 500, pr: 700 }, rule: 'line', band: 'round' },
    deco: [],
    palettes: {
      dark: pal({ bg: '#111113', title: '#fafafa', sub: '#8b8b93', head: '#fafafa', ink: '#e4e4e7', price: '#ffffff', accent: '#8b5cf6', band: ['#7c3aed', '#27272a'], bandInk: '#ffffff', deco: ['#8b5cf6'] }),
      light: pal({ bg: '#ffffff', bg2: '#f4f4f5', title: '#09090b', sub: '#71717a', head: '#09090b', ink: '#18181b', price: '#09090b', accent: '#7c3aed', band: ['#7c3aed', '#18181b'], bandInk: '#ffffff', deco: ['#7c3aed'] }),
    },
  },
  {
    key: 'popart', name: 'Поп-арт', note: 'Комикс: растр и «бах!»', group: 'general', native: 'light',
    style: { title: { ...F('Rubik Mono One', 400), size: 6.2, spacing: 0, effect: 'shadow' }, head: { ...F('Rubik', 800), upper: true, spacing: 0.02 }, mark: 'star', rule: 'thick', band: 'offset' },
    deco: [
      { k: 'pattern', name: 'halftone', size: 3, opacity: 0.1 },
      { k: 'prop', name: 'burst', at: 'tr', x: 2, y: -1, w: 20, anim: 'pulse', dur: 1.6 },
    ],
    palettes: {
      light: pal({ bg: '#ffe14d', bg2: '#ffd21f', title: '#111111', sub: '#a8005a', head: '#111111', ink: '#111111', price: '#111111', accent: '#e5007d', band: ['#111111', '#c8006c'], bandInk: '#ffffff', bandHead: '#ffe14d', deco: ['#e5007d', '#00a3e0', '#111111', '#ffffff'] }),
      dark: pal({ bg: '#121212', bg2: '#0c0c0c', title: '#ffe14d', sub: '#00b7ff', head: '#ff3ea5', ink: '#f5f5f5', price: '#ffe14d', accent: '#ff3ea5', band: ['#c8006c', '#005f96'], bandInk: '#ffffff', bandHead: '#ffe14d', deco: ['#ff3ea5', '#00b7ff', '#ffe14d', '#ffffff'] }),
    },
  },
  {
    key: 'cyber', name: 'Киберпанк', note: 'Неон, сетка и помехи', group: 'general', native: 'dark',
    style: { title: { ...F('Rubik Glitch', 400), size: 7.6 }, head: { ...F('Tektur', 700), upper: true, spacing: 0.06 }, mark: 'bar', rule: 'thick', band: 'square' },
    deco: [
      { k: 'pattern', name: 'grid', size: 6, opacity: 0.07 },
      { k: 'particles', shape: 'bar', n: 5, colors: [0, 1], size: [4, 10], motion: 'twinkle', opacity: 0.45, dur: [1.4, 3] },
    ],
    palettes: {
      dark: pal({ bg: '#0a0a12', bg2: '#06060c', glow: '#00f0ff', title: '#fcee0a', sub: '#00f0ff', head: '#fcee0a', ink: '#e6f7ff', price: '#00f0ff', accent: '#ff2a6d', band: ['#c2185b', '#141428'], bandInk: '#ffffff', bandHead: '#fcee0a', bandPrice: '#ffffff', deco: ['#00f0ff', '#ff2a6d', '#fcee0a'] }),
      light: pal({ bg: '#fcee0a', bg2: '#f0e000', title: '#0a0a12', sub: '#a3104c', head: '#0a0a12', ink: '#0a0a12', price: '#0a0a12', accent: '#c2185b', band: ['#0a0a12', '#a3104c'], bandInk: '#ffffff', bandHead: '#fcee0a', bandPrice: '#ffffff', deco: ['#0a0a12', '#c2185b', '#00a3b0'] }),
    },
  },
  {
    key: 'arcade', name: 'Аркада', note: 'Пиксели, монетки, пришельцы', group: 'general', native: 'dark',
    style: { title: { ...F('Press Start 2P', 400), size: 5.2, spacing: 0 }, head: { ...F('Pixelify Sans', 700), upper: true, spacing: 0.04 }, mark: 'square', rule: 'dashed', band: 'square' },
    deco: [
      { k: 'prop', name: 'invader', at: 'tr', x: 5, y: 2, w: 9, anim: 'bob', dur: 1.2 },
      { k: 'prop', name: 'pixheart', at: 'tr', x: 18, y: 3, w: 4, anim: 'blink', dur: 0.9 },
      { k: 'prop', name: 'coin', at: 'tr', x: 25, y: 3, w: 3, anim: 'pulse', dur: 0.8 },
      { k: 'prop', name: 'coin', at: 'band-r', x: 0.04, y: 1, w: 3, anim: 'bob', dur: 0.7 },
    ],
    palettes: {
      dark: pal({ bg: '#0b0b23', bg2: '#06061a', glow: '#7c3aed', title: '#ffd60a', sub: '#22d3ee', head: '#ff4fd8', ink: '#eef2ff', price: '#ffd60a', accent: '#22d3ee', band: ['#6d28d9', '#1e1b4b'], bandInk: '#ffffff', bandHead: '#ffd60a', deco: ['#22d3ee', '#ff4fd8', '#ffd60a'] }),
      light: pal({ bg: '#eef4ff', bg2: '#dde8ff', title: '#3b1fa8', sub: '#0e6a82', head: '#be185d', ink: '#111633', price: '#3b1fa8', accent: '#0e7490', band: ['#3b1fa8', '#be185d'], bandInk: '#ffffff', bandHead: '#ffd60a', deco: ['#0e7490', '#be185d', '#d97706'] }),
    },
  },
  {
    key: 'space', name: 'Космос', note: 'Звёзды, планета, туманность', group: 'general', native: 'dark',
    style: { title: { ...F('Unbounded', 700), size: 6.4, spacing: 0.04 }, head: { ...F('Unbounded', 600), upper: true, spacing: 0.04 }, mark: 'sparkle', rule: 'fade', band: 'glow' },
    deco: [
      { k: 'glow', x: 75, y: 30, size: 90, color: 3, alpha: 0.12 },
      { k: 'particles', shape: 'dot', n: 16, colors: [2], size: [0.3, 0.7], motion: 'twinkle', opacity: 0.9 },
      { k: 'particles', shape: 'sparkle', n: 4, colors: [0, 1], size: [1.4, 2.4], motion: 'twinkle', opacity: 0.8 },
      { k: 'prop', name: 'planet', at: 'tr', x: -4, y: -2, w: 30, anim: 'bob', dur: 8 },
    ],
    palettes: {
      dark: pal({ bg: '#070818', bg2: '#0e0a2a', glow: '#6d5dfc', title: '#ffffff', sub: '#a5b4fc', head: '#c4b5fd', ink: '#e0e7ff', price: '#ffffff', accent: '#8b7cff', band: ['#4c3fd1', '#1c1747'], bandInk: '#ffffff', bandHead: '#c4f1ff', deco: ['#8b7cff', '#22d3ee', '#ffffff', '#f472b6'] }),
      light: pal({ bg: '#eef0ff', bg2: '#dfe3ff', title: '#1e1b4b', sub: '#4c3fd1', head: '#3730a3', ink: '#1e1b4b', price: '#3730a3', accent: '#4c3fd1', band: ['#3730a3', '#1e1b4b'], bandInk: '#ffffff', bandHead: '#c4f1ff', deco: ['#6d5dfc', '#0891b2', '#8b93d6', '#db2777'] }),
    },
  },
  {
    key: 'autumn', name: 'Осень', note: 'Клёны и листопад', group: 'general', native: 'dark',
    style: { title: { ...F('Lora', 700, true), upper: false, size: 8.4 }, head: { ...F('Lora', 700), upper: true, spacing: 0.08 }, mark: 'leaf', rule: 'fade', band: 'round' },
    deco: [
      { k: 'particles', shape: 'leaf', n: 10, colors: [0, 1, 2], size: [1.6, 3], motion: 'fall', opacity: 0.8 },
      { k: 'prop', name: 'maple', at: 'tr', x: -2, y: -3, w: 26 },
    ],
    palettes: {
      dark: pal({ bg: '#1e140c', bg2: '#140d07', glow: '#e8742b', title: '#f4c27a', sub: '#e8742b', head: '#f4a259', ink: '#f6ead9', price: '#ffd08a', accent: '#e8742b', band: ['#9a3412', '#4a2a12'], bandInk: '#ffffff', bandHead: '#ffd08a', deco: ['#e8742b', '#f2a93b', '#c7442e', '#5b3a1e'] }),
      light: pal({ bg: '#fbf2e4', bg2: '#f3e2c8', title: '#9a3412', sub: '#92400e', head: '#9a3412', ink: '#2d1d10', price: '#9a3412', accent: '#d9590f', band: ['#9a3412', '#6b3a14'], bandInk: '#ffffff', bandHead: '#ffd08a', deco: ['#e8742b', '#d9902f', '#c7442e', '#5b3a1e'] }),
    },
  },
  {
    key: 'winter', name: 'Зима', note: 'Снегопад и сугробы', group: 'general', native: 'dark',
    style: { title: { ...F('Montserrat Alternates', 700), spacing: 0.08, size: 7 }, head: { ...F('Montserrat Alternates', 600), upper: true, spacing: 0.06 }, mark: 'flake', rule: 'line', band: 'round' },
    deco: [
      { k: 'particles', shape: 'flake', n: 12, colors: [0, 1], size: [1, 2.4], motion: 'fall', opacity: 0.7 },
      { k: 'particles', shape: 'dot', n: 10, colors: [0], size: [0.3, 0.6], motion: 'fall', opacity: 0.6 },
      { k: 'prop', name: 'drifts', at: 'band-c', x: 0, y: 0.7, w: 180, h: 6 },
    ],
    palettes: {
      dark: pal({ bg: '#0b1a33', bg2: '#0f2547', glow: '#93c5fd', title: '#ffffff', sub: '#bfdbfe', head: '#bfdbfe', ink: '#eef4ff', price: '#ffffff', accent: '#93c5fd', band: ['#1e40af', '#173062'], bandInk: '#ffffff', bandHead: '#dbeafe', deco: ['#ffffff', '#dbeafe', '#bfdbfe'] }),
      light: pal({ bg: '#f3f8ff', bg2: '#e1ecfb', title: '#1e3a8a', sub: '#2563eb', head: '#1e3a8a', ink: '#0f1f3d', price: '#1e3a8a', accent: '#3b82f6', band: ['#1e3a8a', '#1e40af'], bandInk: '#ffffff', bandHead: '#dbeafe', deco: ['#93c5fd', '#bfdbfe', '#60a5fa'] }),
    },
  },
  {
    key: 'summer', name: 'Лето', note: 'Солнце днём, светлячки ночью', group: 'general', native: 'light',
    style: { title: { ...F('Nunito', 800), spacing: 0.04, size: 8 }, head: { ...F('Nunito', 800), upper: true, spacing: 0.04 }, body: { family: 'Nunito', nm: 600, pr: 800 }, mark: 'sun', rule: 'thick', band: 'pill' },
    deco: [
      { k: 'prop', name: 'sun', at: 'tr', x: -6, y: -6, w: 30, anim: 'spin', dur: 80, v: 'light' },
      { k: 'particles', shape: 'bokeh', n: 6, colors: [1, 2], size: [3, 6], motion: 'float', opacity: 0.35, v: 'light' },
      { k: 'prop', name: 'moon', at: 'tr', x: 5, y: 2, w: 11, v: 'dark' },
      { k: 'particles', shape: 'spark', n: 14, colors: [0, 1], size: [0.6, 1.2], motion: 'twinkle', opacity: 0.9, v: 'dark' },
    ],
    palettes: {
      light: pal({ bg: '#e6f6ff', bg2: '#fff4d6', title: '#0369a1', sub: '#b45309', head: '#0369a1', ink: '#0b2537', price: '#c2410c', accent: '#f59e0b', band: ['#0369a1', '#c2410c'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#fbbf24', '#fde68a', '#38bdf8', '#ffffff'] }),
      dark: pal({ bg: '#0b1f2a', bg2: '#10283a', glow: '#fbbf24', title: '#fde68a', sub: '#fbbf24', head: '#fde68a', ink: '#f0f9ff', price: '#fde68a', accent: '#fbbf24', band: ['#0369a1', '#9a3412'], bandInk: '#ffffff', bandHead: '#fde68a', deco: ['#fde68a', '#fbbf24', '#38bdf8'] }),
    },
  },
  {
    key: 'whisky', name: 'Виски-бар', note: 'Дерево, янтарь, тёплый свет', group: 'general', native: 'dark',
    style: { title: { ...F('Oswald', 700), spacing: 0.14 }, head: { ...F('Playfair Display', 700), upper: true, spacing: 0.08 }, mark: 'diamond', rule: 'double', band: 'square' },
    deco: [
      { k: 'pattern', name: 'wood', size: 30, opacity: 0.07, color: 1 },
      { k: 'prop', name: 'glass', at: 'tr', x: 5, y: 1, w: 9 },
      { k: 'particles', shape: 'bokeh', n: 6, colors: [0], size: [2, 4], motion: 'twinkle', opacity: 0.25 },
    ],
    palettes: {
      dark: pal({ bg: '#1a110a', bg2: '#120b06', glow: '#d98b2b', title: '#f0b65a', sub: '#c98a3a', head: '#f0b65a', ink: '#f4e7d4', price: '#ffd28a', accent: '#d98b2b', band: ['#7a3e12', '#2e1d10'], bandInk: '#fff3e0', bandHead: '#f0b65a', bandPrice: '#ffffff', deco: ['#d98b2b', '#f0b65a', '#ffffff', '#7a3e12'] }),
      light: pal({ bg: '#f3e6cf', bg2: '#e7d3b0', title: '#5a2d0c', sub: '#7a4c1f', head: '#5a2d0c', ink: '#2a180a', price: '#5a2d0c', accent: '#a0601e', band: ['#5a2d0c', '#2a180a'], bandInk: '#fff3e0', bandHead: '#f0b65a', bandPrice: '#ffffff', deco: ['#c47a26', '#5a2d0c', '#ffffff', '#7a3e12'] }),
    },
  },
]
