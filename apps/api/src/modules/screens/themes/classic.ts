/**
 * Классические темы — первые семь, нарисованные вручную в tv-menu.html. Их CSS и
 * декор живут в странице (классы t-<key> + v-dark / v-light); здесь — шрифты,
 * палитры для миниатюр HUB и даты Хеллоуина. Второй вид каждой (светлый у ночных,
 * тёмный у «бумажных») — тоже в странице, правилами .t-<key>.v-<вид>.
 */
import { F, pal } from './general.js'
import type { ThemeDef } from './types.js'

export const CLASSIC_THEMES: ThemeDef[] = [
  {
    key: 'night', name: 'Ночь', note: 'Фирменная: фиолетовая лента', group: 'classic', native: 'dark', classicFonts: [],
    palettes: {
      dark: pal({ bg: '#0f0b17', glow: '#8c52ff', title: '#fffcf8', sub: '#a78bfa', head: '#c4b5fd', ink: '#ede7f5', price: '#ffffff', accent: '#a78bfa', band: ['#8c52ff', '#5e17eb'], bandInk: '#ffffff', deco: ['#8c52ff', '#4cd7f6'] }),
      light: pal({ bg: '#f7f4fc', bg2: '#ebe4f7', glow: '#c4b5fd', title: '#1d1233', sub: '#6d28d9', head: '#5b21b6', ink: '#1f1830', price: '#120b22', accent: '#6d28d9', band: ['#6d28d9', '#4c1d95'], bandInk: '#ffffff', deco: ['#8c52ff', '#0891b2'] }),
    },
  },
  {
    key: 'neon', name: 'Неон', note: 'Вывеска на кирпичной стене', group: 'classic', native: 'dark', classicFonts: [F('Comfortaa', 700)],
    palettes: {
      dark: pal({ bg: '#0b0810', glow: '#a855f7', title: '#ffffff', sub: '#67e8f9', head: '#f5d0fe', ink: '#f3eeff', price: '#ffffff', accent: '#e879f9', band: ['#0e0918', '#0e0918'], bandInk: '#ffffff', bandHead: '#cffafe', deco: ['#a855f7', '#ec4899'] }),
      light: pal({ bg: '#f6f2f8', bg2: '#ebe3f0', glow: '#e879f9', title: '#7e22ce', sub: '#0e7490', head: '#a21caf', ink: '#1e1428', price: '#581c87', accent: '#c026d3', band: ['#1e1428', '#1e1428'], bandInk: '#ffffff', bandHead: '#a5f3fc', deco: ['#a855f7', '#ec4899'] }),
    },
  },
  {
    key: 'deco', name: 'Ар-деко', note: 'Чикаго 20-х: чёрный и золото', group: 'classic', native: 'dark', classicFonts: [F('Forum', 400)],
    palettes: {
      dark: pal({ bg: '#0b0a0d', title: '#f2dcaa', sub: '#b89a5c', head: '#ecd29a', ink: '#ece4d3', price: '#e9c77f', accent: '#d9b56d', band: ['#1c1430', '#120f19'], bandInk: '#f6efe0', bandHead: '#f2dcaa', deco: ['#d9b56d'] }),
      light: pal({ bg: '#f6f0e2', bg2: '#ece2cb', title: '#1a1612', sub: '#7d5f22', head: '#1a1612', ink: '#231d16', price: '#6e5018', accent: '#a8843c', band: ['#1a1612', '#2a2218'], bandInk: '#f6efe0', bandHead: '#e9c77f', deco: ['#a8843c'] }),
    },
  },
  {
    key: 'synth', name: 'Синтвейв', note: 'Закат 80-х, бегущая сетка', group: 'classic', native: 'dark', classicFonts: [F('Russo One', 400)],
    palettes: {
      dark: pal({ bg: '#10031d', bg2: '#2a0846', title: '#ffffff', sub: '#4cd7f6', head: '#ff5ce1', ink: '#f8eeff', price: '#5fe3ff', accent: '#ff4fd8', band: ['#e0249e', '#7c1fd6'], bandInk: '#ffffff', deco: ['#ffa23d', '#ff3d9a'] }),
      light: pal({ bg: '#fff3f8', bg2: '#ffd6e8', title: '#6d28d9', sub: '#0e7490', head: '#be185d', ink: '#2a0a3a', price: '#5b21b6', accent: '#db2777', band: ['#be185d', '#6d28d9'], bandInk: '#ffffff', deco: ['#ffa23d', '#ff3d9a'] }),
    },
  },
  {
    key: 'avant', name: 'Конструктивизм', note: 'Плакат: бумага и гротеск', group: 'classic', native: 'light', classicFonts: [F('Dela Gothic One', 400)],
    palettes: {
      light: pal({ bg: '#ede3cf', title: '#111111', sub: '#5e17eb', head: '#111111', ink: '#171412', price: '#111111', accent: '#e2461d', band: ['#e2461d', '#5e17eb'], bandInk: '#fff7e8', deco: ['#5e17eb', '#e2461d'] }),
      dark: pal({ bg: '#151311', bg2: '#0e0d0c', title: '#ede3cf', sub: '#a98bff', head: '#ede3cf', ink: '#ede3cf', price: '#ffffff', accent: '#e2461d', band: ['#c53a14', '#5e17eb'], bandInk: '#ffffff', deco: ['#5e17eb', '#e2461d'] }),
    },
  },
  {
    key: 'dossier', name: 'Досье', note: 'Дело мафии: машинка, штамп', group: 'classic', native: 'light', classicFonts: [F('PT Mono', 400), F('PT Mono', 700)],
    palettes: {
      light: pal({ bg: '#e9dec4', title: '#1f1a14', sub: '#6b5a44', head: '#1f1a14', ink: '#2a221a', price: '#111111', accent: '#b3261e', band: ['#cba566', '#d6b47a'], bandInk: '#1f1a14', bandPrice: '#8f1d17', deco: ['#b3261e'] }),
      dark: pal({ bg: '#1d1a16', bg2: '#14120f', title: '#efe6d2', sub: '#b8a68a', head: '#efe6d2', ink: '#e6dcc8', price: '#ffffff', accent: '#e0483e', band: ['#5a4426', '#4a381f'], bandInk: '#f5ecd8', bandPrice: '#ffd9a0', deco: ['#e0483e'] }),
    },
  },
  {
    key: 'halloween', name: 'Хеллоуин', note: 'Тыквы, летучие мыши, паутина', group: 'holiday', native: 'dark',
    holiday: { window: { from: '10-25', to: '10-31' }, dates: '25–31 октября' },
    classicFonts: [F('Rubik Wet Paint', 400), F('Rubik', 500), F('Rubik', 700), F('Rubik', 800)],
    palettes: {
      dark: pal({ bg: '#0b0712', title: '#ff7a1a', sub: '#b388ff', head: '#ff8a1f', ink: '#f7eddc', price: '#ffb347', accent: '#ff8a1f', band: ['#ff7a1a', '#5b21b6'], bandInk: '#ffffff', deco: ['#ff7a1a', '#7c3aed'] }),
      light: pal({ bg: '#f6ead8', bg2: '#ecd6b8', title: '#c2410c', sub: '#6d28d9', head: '#c2410c', ink: '#24140a', price: '#7c2d12', accent: '#ea580c', band: ['#c2410c', '#5b21b6'], bandInk: '#ffffff', deco: ['#ea580c', '#6d28d9'] }),
    },
  },
]
