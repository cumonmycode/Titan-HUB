// Иконки набора HUB ID. Вместе с text.ts — единственное, чем набор в My HUB отличается
// от MafHUB: здесь всё идёт через реестр иконок приложения (components/icon.tsx).
import { Icon, type IconName } from '@/components/icon';

export type HubIconName =
  | 'tg' | 'face' | 'lock' | 'phone' | 'check' | 'link' | 'refresh' | 'shield' | 'back'
  | 'user' | 'users' | 'delete' | 'tv' | 'tablet' | 'qr' | 'logout' | 'plus';

const NAMES: Record<HubIconName, IconName> = {
  tg: 'telegram',
  face: 'faceid',
  lock: 'lock',
  phone: 'device',
  check: 'check',
  link: 'link',
  refresh: 'refresh',
  shield: 'shield',
  back: 'back',
  user: 'person',
  users: 'fund',
  delete: 'backspace',
  tv: 'tv',
  tablet: 'tablet',
  qr: 'qr',
  logout: 'logout',
  plus: 'add',
};

interface HubIconProps {
  name: HubIconName;
  size?: number;
  color: string;
}

export function HubIcon({ name, size = 18, color }: HubIconProps) {
  return <Icon name={NAMES[name]} size={size} color={color} />;
}
