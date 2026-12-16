// Обновление по воздуху: планшет сам проверяет mafhub.pro/apps/home/latest.json и, если там
// версия новее, нативный модуль киоска скачивает и молча ставит её (Titan Home — владелец
// устройства). После установки система снова открывает киоск: он — «Домой».
import { useEffect } from 'react';

import { Kiosk } from '../../modules/titan-kiosk';

const FIRST_CHECK_MS = 90_000;
const CHECK_EVERY_MS = 30 * 60_000;

async function checkOnce(): Promise<void> {
  try {
    await Kiosk.checkForUpdate();
  } catch {
    // Нет сети или сбой установки — модуль сам запомнил неудачу, попробуем в следующий раз.
  }
}

/** Проверять обновление вскоре после запуска и дальше раз в полчаса. */
export function useAppUpdates(): void {
  useEffect(() => {
    if (!Kiosk.available) return undefined;
    let every: ReturnType<typeof setInterval> | undefined;
    const first = setTimeout(() => {
      void checkOnce();
      every = setInterval(() => void checkOnce(), CHECK_EVERY_MS);
    }, FIRST_CHECK_MS);
    return () => {
      clearTimeout(first);
      if (every) clearInterval(every);
    };
  }, []);
}
