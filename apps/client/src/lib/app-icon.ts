// Значок приложения на рабочем столе: «Прожектор» — основной, остальные — альтернативные
// (плагин expo-alternate-app-icons в app.json; картинки собирает scripts/app-icons.py).
// Какой значок стоит, знает сама система, поэтому выбор нигде не хранится: читаем его
// при запуске и после смены.
import { getAppIconName, setAlternateAppIcon, supportsAlternateIcons } from 'expo-alternate-app-icons';
import type { ImageSourcePropType } from 'react-native';
import { create } from 'zustand';

/** null — основной значок; иначе имя альтернативного, как в app.json. */
export type AppIconKey = null | 'Gradient' | 'Brick' | 'Smoke';

export interface AppIconOption {
  key: AppIconKey;
  title: string;
  preview: ImageSourcePropType;
}

export const APP_ICONS: readonly AppIconOption[] = [
  { key: null, title: 'Прожектор', preview: require('../../assets/images/app-icons/spotlight/preview.png') },
  { key: 'Gradient', title: 'Закат', preview: require('../../assets/images/app-icons/gradient/preview.png') },
  { key: 'Brick', title: 'Стена', preview: require('../../assets/images/app-icons/brick/preview.png') },
  { key: 'Smoke', title: 'Дым', preview: require('../../assets/images/app-icons/smoke/preview.png') },
];

const KNOWN = new Set<string>(APP_ICONS.flatMap((o) => (o.key ? [o.key] : [])));

function readCurrent(): AppIconKey {
  try {
    const name = getAppIconName();
    return name && KNOWN.has(name) ? (name as AppIconKey) : null;
  } catch {
    return null; // веб-превью и сборки без нативного модуля
  }
}

export const appIconsSupported = (() => {
  try {
    return supportsAlternateIcons;
  } catch {
    return false;
  }
})();

interface AppIconState {
  current: AppIconKey;
  /** Сменить значок; ошибку отдаёт наружу — экран покажет её пользователю. */
  change: (key: AppIconKey) => Promise<void>;
}

export const useAppIcon = create<AppIconState>((set) => ({
  current: readCurrent(),
  change: async (key) => {
    await setAlternateAppIcon(key);
    set({ current: readCurrent() ?? key });
  },
}));

export function appIconTitle(key: AppIconKey): string {
  return APP_ICONS.find((o) => o.key === key)?.title ?? APP_ICONS[0]!.title;
}
