// Оформление HUB ID «Неоновый шёлк» — одно на сайте и во всех приложениях
// (доски Buttons, Apps, Telegram в docs/hub-id-design). Экран входа всегда тёмный:
// это фирменная заставка, а не системная форма.
import { Easing } from 'react-native-reanimated';

export const HID = {
  bg: '#07050C',
  text: '#F5F3FF',
  label: '#DDD6EA',
  muted: '#B9B2C9',
  faint: '#8A8499',
  lilac: '#C4B5FD',
  lilacSoft: '#E9D5FF',
  pink: '#E879F9',
  pinkLight: '#F0ABFC',
  violet: '#7645F3',
  magenta: '#D946EF',
  ink: '#1B0B33',
  tg: '#7DD3FC',
  tgDeep: '#2AABEE',
  red: '#FCA5A5',
  avatar: '#1A1230',
} as const;

export const GRADIENT = {
  primary: 'linear-gradient(180deg, #F5EBFF 0%, #D8B4FE 48%, #B57BFF 100%)',
  telegram: 'linear-gradient(180deg, #5CC8F5 0%, #1E96C8 100%)',
  sheet: 'linear-gradient(170deg, rgba(60,38,110,0.62) 0%, rgba(16,10,30,0.92) 60%, rgba(12,8,22,0.96) 100%)',
  ring: 'linear-gradient(135deg, #A78BFA 0%, #F0ABFC 100%)',
  avatarRing: 'linear-gradient(135deg, #7645F3 0%, #D946EF 50%, #F0ABFC 100%)',
  bar: 'linear-gradient(90deg, #A78BFA 0%, #F0ABFC 100%)',
  silkViolet: 'linear-gradient(90deg, #0C0616 0%, #2B1260 38%, #7645F3 55%, #22104A 68%, #0A0512 100%)',
  silkMagenta: 'linear-gradient(90deg, #0B0512 0%, #3A0F45 30%, #C026D3 50%, #3B0D4A 62%, #090410 100%)',
  glow: 'radial-gradient(circle at 30% 18%, rgba(118,69,243,0.42) 0%, rgba(118,69,243,0) 58%)',
} as const;

/** Быстро и без отскока: появление ~200 мс, перестановка ~180 мс. */
export const MOTION = {
  enter: 220,
  move: 180,
  press: 120,
  shake: 420,
  ease: Easing.bezier(0.16, 1, 0.3, 1),
  inOut: Easing.inOut(Easing.sin),
} as const;

/** Билет входа через Telegram живёт 5 минут. */
export const TICKET_MS = 5 * 60 * 1000;

/** Только цифры номера без «+7» / «8», не больше 10. */
export function nationalDigits(text: string): string {
  let d = text.replace(/\D/g, '');
  if (d.length === 11 && (d.startsWith('7') || d.startsWith('8'))) d = d.slice(1);
  return d.slice(0, 10);
}

/** 9161234567 → «916 123-45-67». */
export function formatDigits(d: string): string {
  const parts = [d.slice(0, 3), d.slice(3, 6), d.slice(6, 8), d.slice(8, 10)];
  let out = parts[0];
  if (parts[1]) out += ` ${parts[1]}`;
  if (parts[2]) out += `-${parts[2]}`;
  if (parts[3]) out += `-${parts[3]}`;
  return out;
}
