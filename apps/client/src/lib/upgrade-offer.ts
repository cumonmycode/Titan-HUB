import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useRef } from 'react';

import { hubIdUpgrade } from './hub-id';

/**
 * «Один HUB ID» после старого входа (доска Upgrade): если профиль клуба ещё не связан
 * с HUB ID, сразу после входа выезжает предложение. «Позже» — не раньше чем через неделю.
 */
const SNOOZE_KEY = 'titan_upgrade_snooze';
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

export async function snoozeUpgrade(): Promise<void> {
  await SecureStore.setItemAsync(SNOOZE_KEY, String(Date.now() + SNOOZE_MS)).catch(() => {});
}

/** Один раз за запуск, пока клиент вошёл (не в демо). */
export function useUpgradeOffer(): void {
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void (async () => {
      const raw = await SecureStore.getItemAsync(SNOOZE_KEY).catch(() => null);
      if (raw && Number(raw) > Date.now()) return;
      const status = await hubIdUpgrade.status().catch(() => null);
      if (status?.available && !status.linked) router.push('/hub-id-upgrade');
    })();
  }, []);
}
