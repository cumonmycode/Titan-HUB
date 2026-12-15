// Иконки набора HUB ID. Единственный файл набора, который различается между
// MafHUB и My HUB: здесь SF Symbols (на Android их подменяет src/compat/android).
import { SymbolView } from 'expo-symbols';

export type HubIconName =
  | 'tg' | 'face' | 'lock' | 'phone' | 'check' | 'link' | 'refresh' | 'shield' | 'back'
  | 'user' | 'users' | 'delete' | 'tv' | 'tablet' | 'qr' | 'logout' | 'plus';

const SF: Record<HubIconName, string> = {
  tg: 'paperplane.fill',
  face: 'faceid',
  lock: 'lock.fill',
  phone: 'iphone',
  check: 'checkmark',
  link: 'link',
  refresh: 'arrow.clockwise',
  shield: 'checkmark.shield.fill',
  back: 'chevron.left',
  user: 'person.fill',
  users: 'person.2.fill',
  delete: 'delete.left',
  tv: 'tv',
  tablet: 'ipad.landscape',
  qr: 'qrcode',
  logout: 'rectangle.portrait.and.arrow.right',
  plus: 'plus',
};

interface HubIconProps {
  name: HubIconName;
  size?: number;
  color: string;
}

export function HubIcon({ name, size = 18, color }: HubIconProps) {
  return (
    <SymbolView
      name={SF[name] as never}
      size={size}
      tintColor={color}
      weight="semibold"
      resizeMode="scaleAspectFit"
      style={{ width: size, height: size }}
    />
  );
}
