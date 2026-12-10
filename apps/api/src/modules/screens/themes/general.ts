/**
 * Общие темы экрана меню (на любой день). У каждой — светлый и тёмный вид.
 * Шрифты — только с кириллицей (проверено по Google Fonts 2026-12-10).
 */
import type { Font, Palette, ThemeDef } from './types.js'

export const F = (family: string, weight: number, italic = false): Font => (italic ? { family, weight, italic } : { family, weight })

type PalIn = Omit<Palette, 'bg2' | 'glow' | 'title' | 'sub' | 'head' | 'price' | 'bandHead' | 'bandPrice'> &
  Partial<Pick<Palette, 'bg2' | 'glow' | 'title' | 'sub' | 'head' | 'price' | 'bandHead' | 'bandPrice'>>

/** Палитра с разумными умолчаниями: заголовки — акцентом, цены — цветом текста. */
export const pal = (p: PalIn): Palette => ({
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
    key: 'kraft', name: 'Крафт', note: 'Крафтовая бумага и штамп', group: 'general', native: 'light',
    style: { title: { ...F('Oswald', 700), spacing: 0.08, size: 7.6 }, head: { ...F('Oswald', 600), upper: true, spacing: 0.1 }, rule: 'dashed', band: 'square' },
    deco: [
      { k: 'pattern', name: 'dots', size: 3, opacity: 0.08, color: 1 },
      { k: 'prop', name: 'stamp', at: 'tr', x: 5, y: 1, w: 15, rot: 12, opacity: 0.7 },
    ],
    palettes: {
      light: pal({ bg: '#d2b48c', bg2: '#c4a27a', title: '#2b1d12', sub: '#4a3019', head: '#2b1d12', ink: '#24170d', price: '#24170d', accent: '#8b2e1a', band: ['#2b1d12', '#8b2e1a'], bandInk: '#f4e6cf', bandPrice: '#ffffff', deco: ['#8b2e1a', '#2b1d12'] }),
      dark: pal({ bg: '#2a1e15', bg2: '#1e150e', title: '#e9c89b', sub: '#c9a77c', head: '#e9c89b', ink: '#f1e3cf', price: '#ffd9a3', accent: '#c0573a', band: ['#a64a30', '#3a2a1e'], bandInk: '#fff4e6', bandPrice: '#ffffff', deco: ['#c0573a', '#e9c89b'] }),
    },
  },
  {
    key: 'bistro', name: 'Бистро', note: 'Полосатый навес, гирлянда вечером', group: 'general', native: 'light',
    style: { title: { ...F('Playfair Display', 700, true), upper: false, size: 8 }, head: { ...F('Montserrat', 700), upper: true, spacing: 0.12 }, mark: 'dot', rule: 'line', band: 'round' },
    deco: [
      { k: 'prop', name: 'awning', at: 'tl', x: 0, y: 0, w: 180, h: 3, v: 'light' },
      { k: 'prop', name: 'garland', at: 'tl', x: 0, y: 0, w: 180, h: 6, v: 'dark' },
    ],
    palettes: {
      light: pal({ bg: '#fbf7ef', bg2: '#f2ebdd', title: '#b4232c', sub: '#1f3a5f', head: '#1f3a5f', ink: '#1f2430', price: '#b4232c', accent: '#b4232c', band: ['#b4232c', '#1f3a5f'], bandInk: '#ffffff', bandHead: '#ffe7c2', deco: ['#b4232c', '#1f3a5f', '#f2c14e', '#ffffff', '#4b5563'] }),
      dark: pal({ bg: '#121a2a', bg2: '#0c1220', glow: '#f2c14e', title: '#ffe7c2', sub: '#f2c14e', head: '#f2c14e', ink: '#eef0f5', price: '#ffffff', accent: '#e04b54', band: ['#b4232c', '#24324d'], bandInk: '#ffffff', bandHead: '#ffe7c2', deco: ['#f2c14e', '#ffd98a', '#ffb86b', '#ffe7c2', '#8a94a8'] }),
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
    key: 'bauhaus', name: 'Баухаус', note: 'Круг, треугольник, квадрат', group: 'general', native: 'light',
    style: { title: { ...F('Jost', 700), spacing: 0.02, size: 8 }, head: { ...F('Jost', 600), upper: true, spacing: 0.08 }, body: { family: 'Jost', nm: 500, pr: 700 }, mark: 'square', rule: 'thick', band: 'offset' },
    deco: [
      { k: 'prop', name: 'circle', at: 'tr', x: -8, y: -8, w: 26 },
      { k: 'prop', name: 'triangle', at: 'tr', x: 19, y: 2, w: 9, rot: 12 },
      { k: 'prop', name: 'block', at: 'tr', x: 6, y: 15, w: 5, rot: 20 },
    ],
    palettes: {
      light: pal({ bg: '#f2ead8', bg2: '#ebe1cb', title: '#111111', sub: '#b8321f', head: '#111111', ink: '#161616', price: '#111111', accent: '#c4321d', band: ['#1f4fa3', '#c4321d'], bandInk: '#ffffff', deco: ['#d6402a', '#f2b51b', '#1f4fa3', '#111111'] }),
      dark: pal({ bg: '#161616', bg2: '#101010', title: '#f2ead8', sub: '#f2b51b', head: '#f2ead8', ink: '#f0ebe0', price: '#ffffff', accent: '#f2b51b', band: ['#1f4fa3', '#c4321d'], bandInk: '#ffffff', deco: ['#d6402a', '#f2b51b', '#2f62c4', '#f2ead8'] }),
    },
  },
  {
    key: 'retro70', name: 'Ретро 70-х', note: 'Радуга, горчица и терракота', group: 'general', native: 'light',
    style: { title: { ...F('Seymour One', 400), upper: false, size: 6.4, spacing: -0.01 }, head: { ...F('Rubik', 700), upper: true, spacing: 0.06 }, mark: 'sun', rule: 'thick', band: 'pill' },
    deco: [{ k: 'prop', name: 'arcs', at: 'band-r', x: 0.06, y: 1, w: 26 }],
    palettes: {
      light: pal({ bg: '#f6e7c8', bg2: '#efd9ae', title: '#7a3b14', sub: '#9a4a12', head: '#7a3b14', ink: '#3b2410', price: '#7a3b14', accent: '#d2691e', band: ['#7a3b14', '#a84b18'], bandInk: '#fff1d6', bandHead: '#ffd27a', bandPrice: '#ffffff', deco: ['#7a3b14', '#b5541c', '#e08a1e', '#f2b33d', '#8a9a3b'] }),
      dark: pal({ bg: '#2b1a0e', bg2: '#1f1209', title: '#f2b33d', sub: '#e08a1e', head: '#f2b33d', ink: '#f6e7c8', price: '#ffd27a', accent: '#e08a1e', band: ['#a84b18', '#5a3418'], bandInk: '#fff1d6', bandHead: '#ffd27a', bandPrice: '#ffffff', deco: ['#7a3b14', '#b5541c', '#e08a1e', '#f2b33d', '#8a9a3b'] }),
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
    key: 'terminal', name: 'Терминал', note: 'Зелёный код на чёрном экране', group: 'general', native: 'dark',
    style: { title: { ...F('IBM Plex Mono', 700), size: 7, spacing: 0.02, effect: 'glow' }, head: { ...F('IBM Plex Mono', 600), upper: true }, body: { family: 'IBM Plex Mono', nm: 400, pr: 600 }, mark: 'square', rule: 'dashed', band: 'square' },
    deco: [
      { k: 'pattern', name: 'scanlines', size: 0.6, opacity: 0.06 },
      { k: 'particles', shape: 'digit', n: 10, colors: [0, 1], size: [1.2, 1.8], motion: 'drop', opacity: 0.3, dur: [10, 18] },
    ],
    palettes: {
      dark: pal({ bg: '#020a04', bg2: '#031006', glow: '#22c55e', title: '#4ade80', sub: '#22c55e', head: '#4ade80', ink: '#bbf7d0', price: '#86efac', accent: '#22c55e', band: ['#14532d', '#052e16'], bandInk: '#dcfce7', bandHead: '#86efac', bandPrice: '#ffffff', deco: ['#22c55e', '#4ade80'] }),
      light: pal({ bg: '#f4f6f4', bg2: '#e8ece8', title: '#14532d', sub: '#15803d', head: '#14532d', ink: '#0f1f14', price: '#166534', accent: '#15803d', band: ['#14532d', '#1f2937'], bandInk: '#f0fdf4', bandHead: '#86efac', bandPrice: '#ffffff', deco: ['#15803d', '#166534'] }),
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
    key: 'aurora', name: 'Северное сияние', note: 'Зелёные волны света над тундрой', group: 'general', native: 'dark',
    style: { title: { ...F('Philosopher', 700), spacing: 0.08 }, head: { ...F('Philosopher', 700), upper: true, spacing: 0.06 }, mark: 'sparkle', rule: 'fade', band: 'round' },
    deco: [
      { k: 'glow', x: 28, y: 8, size: 90, color: 0, alpha: 0.26 },
      { k: 'glow', x: 72, y: 14, size: 80, color: 1, alpha: 0.2 },
      { k: 'glow', x: 52, y: 2, size: 70, color: 2, alpha: 0.18 },
      { k: 'particles', shape: 'dot', n: 12, colors: [3], size: [0.3, 0.6], motion: 'twinkle', opacity: 0.85, v: 'dark' },
    ],
    palettes: {
      dark: pal({ bg: '#051622', bg2: '#0a2a3a', title: '#e6fffa', sub: '#5eead4', head: '#99f6e4', ink: '#e6f6f4', price: '#ffffff', accent: '#2dd4bf', band: ['#0f766e', '#164e63'], bandInk: '#ffffff', bandHead: '#a7f3d0', deco: ['#34d399', '#22d3ee', '#a78bfa', '#ffffff'] }),
      light: pal({ bg: '#eefbf8', bg2: '#dcf3f0', title: '#0f3d4a', sub: '#0f766e', head: '#0f5f5a', ink: '#0f2a33', price: '#0f3d4a', accent: '#0d9488', band: ['#0f766e', '#164e63'], bandInk: '#ffffff', bandHead: '#a7f3d0', deco: ['#14b8a6', '#0891b2', '#8b5cf6', '#94a3b8'] }),
    },
  },
  {
    key: 'ocean', name: 'Океан', note: 'Волны и пузырьки', group: 'general', native: 'dark',
    style: { title: { ...F('Nunito', 800), spacing: 0.06, size: 7.6 }, head: { ...F('Nunito', 800), upper: true, spacing: 0.04 }, body: { family: 'Nunito', nm: 600, pr: 800 }, mark: 'bubble', rule: 'line', band: 'pill' },
    deco: [
      { k: 'particles', shape: 'bubble', n: 9, colors: [0, 2], size: [1, 2.6], motion: 'rise', opacity: 0.5, dur: [16, 28] },
      { k: 'prop', name: 'waves', at: 'band-c', x: 0, y: 0.9, w: 180, h: 6 },
    ],
    palettes: {
      dark: pal({ bg: '#04223a', bg2: '#021627', glow: '#22d3ee', title: '#e0fbff', sub: '#67e8f9', head: '#67e8f9', ink: '#e0f2fe', price: '#ffffff', accent: '#22d3ee', band: ['#0e7490', '#0c4a6e'], bandInk: '#ffffff', bandHead: '#a5f3fc', deco: ['#22d3ee', '#0e7490', '#e0fbff'] }),
      light: pal({ bg: '#e8f8fb', bg2: '#cdeef5', title: '#0c4a6e', sub: '#0e7490', head: '#0c4a6e', ink: '#082f49', price: '#0c4a6e', accent: '#0891b2', band: ['#0c4a6e', '#0e7490'], bandInk: '#ffffff', bandHead: '#a5f3fc', deco: ['#38bdf8', '#0891b2', '#0c4a6e'] }),
    },
  },
  {
    key: 'tropics', name: 'Тропики', note: 'Пальмы, гибискус, коралл', group: 'general', native: 'light',
    style: { title: { ...F('Pattaya', 400), upper: false, size: 8.4 }, head: { ...F('Nunito', 800), upper: true, spacing: 0.06 }, mark: 'sun', rule: 'thick', band: 'round' },
    deco: [
      { k: 'prop', name: 'palm', at: 'tr', x: -6, y: -6, w: 40, flip: true, anim: 'sway', dur: 6 },
      { k: 'prop', name: 'hibiscus', at: 'band-l', x: 0, y: 0.7, w: 8 },
    ],
    palettes: {
      light: pal({ bg: '#fff6e5', bg2: '#ffe9c7', title: '#0f766e', sub: '#b8442c', head: '#0f766e', ink: '#1f2a1f', price: '#c2410c', accent: '#ff7a59', band: ['#0f766e', '#c2410c'], bandInk: '#ffffff', bandHead: '#ffe08a', deco: ['#2f9e44', '#1b5e20', '#ff5d73', '#40c057'] }),
      dark: pal({ bg: '#062a24', bg2: '#04201b', glow: '#ff7a59', title: '#ffd166', sub: '#ff9f7a', head: '#ffd166', ink: '#eafff7', price: '#ffd166', accent: '#ff7a59', band: ['#c2410c', '#0f5132'], bandInk: '#ffffff', bandHead: '#ffe08a', deco: ['#2f9e44', '#195a2c', '#ff5d73', '#40c057'] }),
    },
  },
  {
    key: 'sakura', name: 'Сакура', note: 'Ветка вишни и лепестки', group: 'general', native: 'light',
    style: { title: { ...F('Marck Script', 400), upper: false, size: 9 }, head: { ...F('Kurale', 400), upper: true, spacing: 0.08 }, mark: 'petal', rule: 'line', band: 'round' },
    deco: [
      { k: 'particles', shape: 'petal', n: 12, colors: [0, 1], size: [1, 1.8], motion: 'fall', opacity: 0.75, dur: [16, 26] },
      { k: 'prop', name: 'blossom', at: 'tr', x: -2, y: -2, w: 30 },
    ],
    palettes: {
      light: pal({ bg: '#fff5f7', bg2: '#fde7ee', title: '#9d174d', sub: '#be185d', head: '#9d174d', ink: '#3b1f2b', price: '#9d174d', accent: '#ec4899', band: ['#9d174d', '#be185d'], bandInk: '#ffffff', bandHead: '#ffe4ef', deco: ['#f9a8d4', '#f472b6', '#9d174d', '#6b4f3a'] }),
      dark: pal({ bg: '#1a1025', bg2: '#120a1a', glow: '#ec4899', title: '#fbcfe8', sub: '#f9a8d4', head: '#fbcfe8', ink: '#fdf2f8', price: '#ffffff', accent: '#f472b6', band: ['#9d174d', '#3b1f4a'], bandInk: '#ffffff', bandHead: '#ffd6e8', deco: ['#f9a8d4', '#fbcfe8', '#fde68a', '#a07b5c'] }),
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
