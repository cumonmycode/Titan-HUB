// Карта клуба и цвета приложения.
//
// Дизайн карты задаётся статусом клиента: у гостя, новичка и студента — своя карта,
// у резидента (и любого другого статуса клуба) — одна из шести на выбор («Профиль →
// Карта и цвета»). От карты берутся цвета всего приложения: фон с пятнами света,
// акцент кнопок, вкладок и ссылок (useCardTheme). Фоны карт — картинки с линиями
// шляпы (assets/images/cards, сгенерированы из макета «Живое стекло»).
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';

export type ResidentDesign = 'neon' | 'aurora' | 'deco' | 'pinstripe' | 'sunset' | 'felt';
export type CardDesign = 'guest' | 'newbie' | 'student' | ResidentDesign;

/** Пятно света: цвет #rrggbb и его сила. */
export type Glow = readonly [string, number];

export interface CardTheme {
  key: CardDesign;
  title: string;
  text: string;
  texture: number;
  /** Текст на карте. */
  ink: string;
  pill: string;
  pillBorder: string;
  pillText: string;
  /** Фон экранов и три пятна света на нём. */
  bg: string;
  glows: readonly [Glow, Glow, Glow];
  /** Акцент: кнопки, выбранная вкладка, переключатели. */
  accent: string;
  accent2: string;
  /** Текст на акцентной кнопке. */
  onAccent: string;
  /** Светлый акцент: ссылки и значки на тёмном. */
  soft: string;
}

/** #rrggbb + прозрачность → rgba(). */
export function alpha(hex: string, opacity: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${opacity})`;
}

export const CARD_THEMES: Record<CardDesign, CardTheme> = {
  guest: {
    key: 'guest', title: 'Дымка', text: 'Карта гостя: шляпа выдавлена в дымчатом стекле',
    texture: require('../../assets/images/cards/guest.jpg'),
    ink: '#f4f4f5', pill: 'rgba(255,255,255,0.16)', pillBorder: 'rgba(255,255,255,0.3)', pillText: '#e4e4e7',
    bg: '#0c0c0f', glows: [['#52525b', 0.55], ['#71717a', 0.3], ['#3f3f46', 0.45]],
    accent: '#e4e4e7', accent2: '#a1a1aa', onAccent: '#18181b', soft: '#d4d4d8',
  },
  newbie: {
    key: 'newbie', title: 'Мята', text: 'Карта новичка: светящиеся линии на узоре ленты',
    texture: require('../../assets/images/cards/newbie.jpg'),
    ink: '#ecfeff', pill: 'rgba(34,211,238,0.2)', pillBorder: 'rgba(103,232,249,0.55)', pillText: '#cffafe',
    bg: '#061214', glows: [['#0891b2', 0.6], ['#14b8a6', 0.45], ['#6366f1', 0.3]],
    accent: '#22d3ee', accent2: '#2dd4bf', onAccent: '#04262b', soft: '#a5f3fc',
  },
  student: {
    key: 'student', title: 'Тетрадь', text: 'Карта студента: шляпа набросана от руки в клетке',
    texture: require('../../assets/images/cards/student.jpg'),
    ink: '#eff6ff', pill: 'rgba(96,165,250,0.22)', pillBorder: 'rgba(147,197,253,0.55)', pillText: '#dbeafe',
    bg: '#070b18', glows: [['#2563eb', 0.6], ['#4f46e5', 0.45], ['#0ea5e9', 0.3]],
    accent: '#60a5fa', accent2: '#818cf8', onAccent: '#0b1533', soft: '#bfdbfe',
  },
  neon: {
    key: 'neon', title: 'Неон', text: 'Шляпа горит неоновой вывеской, как значок приложения',
    texture: require('../../assets/images/cards/neon.jpg'),
    ink: '#fdf4ff', pill: 'rgba(192,132,252,0.22)', pillBorder: 'rgba(216,180,254,0.6)', pillText: '#f3e8ff',
    bg: '#08060d', glows: [['#7c3aed', 0.7], ['#c026d3', 0.45], ['#4f46e5', 0.4]],
    accent: '#a855f7', accent2: '#ec4899', onAccent: '#ffffff', soft: '#e9d5ff',
  },
  aurora: {
    key: 'aurora', title: 'Аврора', text: 'Сквозь линии шляпы светится северное сияние',
    texture: require('../../assets/images/cards/aurora.jpg'),
    ink: '#ffffff', pill: 'rgba(255,255,255,0.2)', pillBorder: 'rgba(255,255,255,0.4)', pillText: '#ffffff',
    bg: '#0b0912', glows: [['#7c3aed', 0.75], ['#06b6d4', 0.45], ['#db2777', 0.45]],
    accent: '#8b5cf6', accent2: '#06b6d4', onAccent: '#ffffff', soft: '#cffafe',
  },
  deco: {
    key: 'deco', title: 'Ар-деко', text: 'Золотые контуры шляпы расходятся, как в кинотеатре 20-х',
    texture: require('../../assets/images/cards/deco.jpg'),
    ink: '#f6e7c1', pill: 'rgba(240,208,138,0.16)', pillBorder: 'rgba(240,208,138,0.6)', pillText: '#f6e7c1',
    bg: '#0f0912', glows: [['#a16207', 0.5], ['#7e22ce', 0.4], ['#f59e0b', 0.22]],
    accent: '#f5d08a', accent2: '#c9973f', onAccent: '#24132c', soft: '#fde68a',
  },
  pinstripe: {
    key: 'pinstripe', title: 'Пинстрайп', text: 'Костюм в полоску и шляпа с винной лентой',
    texture: require('../../assets/images/cards/pinstripe.jpg'),
    ink: '#f8fafc', pill: 'rgba(225,29,72,0.24)', pillBorder: 'rgba(251,113,133,0.6)', pillText: '#ffe4e6',
    bg: '#0b0c13', glows: [['#9f1239', 0.55], ['#1e3a8a', 0.45], ['#7f1d1d', 0.35]],
    accent: '#f43f5e', accent2: '#9f1239', onAccent: '#ffffff', soft: '#fecdd3',
  },
  sunset: {
    key: 'sunset', title: 'Закат', text: 'Белые линии шляпы на фоне солнца',
    texture: require('../../assets/images/cards/sunset.jpg'),
    ink: '#ffffff', pill: 'rgba(255,255,255,0.22)', pillBorder: 'rgba(255,255,255,0.5)', pillText: '#ffffff',
    bg: '#120a0c', glows: [['#f97316', 0.5], ['#db2777', 0.5], ['#7c3aed', 0.4]],
    accent: '#fb923c', accent2: '#ec4899', onAccent: '#ffffff', soft: '#fed7aa',
  },
  felt: {
    key: 'felt', title: 'Сукно', text: 'Игровой стол, а шляпа прострочена золотой нитью',
    texture: require('../../assets/images/cards/felt.jpg'),
    ink: '#f5e6b8', pill: 'rgba(212,175,55,0.18)', pillBorder: 'rgba(212,175,55,0.65)', pillText: '#f5e6b8',
    bg: '#04100b', glows: [['#047857', 0.6], ['#0f766e', 0.4], ['#ca8a04', 0.25]],
    accent: '#34d399', accent2: '#059669', onAccent: '#022c1e', soft: '#a7f3d0',
  },
};

export const RESIDENT_DESIGNS: ResidentDesign[] = ['neon', 'aurora', 'deco', 'pinstripe', 'sunset', 'felt'];

const isResidentDesign = (v: string | null): v is ResidentDesign => RESIDENT_DESIGNS.some((d) => d === v);

/** Статусы со своей картой; остальные (резидент и статусы клуба) выбирают карту сами. */
const TIER_DESIGNS: Partial<Record<string, CardDesign>> = { guest: 'guest', newbie: 'newbie', student: 'student' };

/** Может ли статус выбирать карту. */
export const canChooseCard = (tier: string | null): boolean => !tier || !TIER_DESIGNS[tier];

export function designFor(tier: string | null, chosen: ResidentDesign): CardDesign {
  return (tier && TIER_DESIGNS[tier]) || chosen;
}

const DESIGN_KEY = 'card_design';
const TIER_KEY = 'card_tier';

interface CardStyleState {
  /** Карта резидента, выбранная в профиле. */
  design: ResidentDesign;
  /** Последний известный статус — чтобы цвета не мигали при запуске, пока грузится кошелёк. */
  tier: string | null;
  setDesign: (design: ResidentDesign) => void;
  setTier: (tier: string) => void;
  load: () => Promise<void>;
}

export const useCardStyle = create<CardStyleState>((set, get) => ({
  design: 'neon',
  tier: null,
  setDesign: (design) => {
    set({ design });
    void SecureStore.setItemAsync(DESIGN_KEY, design).catch(() => {});
  },
  setTier: (tier) => {
    if (get().tier === tier) return;
    set({ tier });
    void SecureStore.setItemAsync(TIER_KEY, tier).catch(() => {});
  },
  load: async () => {
    const [design, tier] = await Promise.all([
      SecureStore.getItemAsync(DESIGN_KEY).catch(() => null),
      SecureStore.getItemAsync(TIER_KEY).catch(() => null),
    ]);
    set({ ...(isResidentDesign(design) ? { design } : {}), ...(tier ? { tier } : {}) });
  },
}));

/** Тема приложения — от карты клиента. */
export function useCardTheme(): CardTheme {
  const key = useCardStyle((s) => designFor(s.tier, s.design));
  return CARD_THEMES[key];
}

const spot = ([hex, strength]: Glow, at: string, reach: number, k: number) =>
  `radial-gradient(circle at ${at}, ${alpha(hex, strength * k)} 0%, ${alpha(hex, 0)} ${reach}%)`;

/**
 * Фон экранов в цветах карты: тёмная основа и неподвижные пятна света — стекло iOS 26
 * преломляет их и окрашивается само. Задаётся стилем контейнера (contentStyle).
 */
export function backdropFor(t: CardTheme) {
  const [a, b, c] = t.glows;
  return {
    backgroundColor: t.bg,
    experimental_backgroundImage: [spot(a, '4% 0%', 52, 0.6), spot(b, '100% 34%', 44, 0.42), spot(c, '6% 84%', 48, 0.42)].join(', '),
  };
}

/** Отсвет сверху шторки (под стеклом iOS 26 или на сплошном фоне). */
export function sheetGlowFor(t: CardTheme): string {
  const [a, b] = t.glows;
  return [spot(a, '12% 0%', 55, 0.42), spot(b, '100% 8%', 40, 0.25)].join(', ');
}
