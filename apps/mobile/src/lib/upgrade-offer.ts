import * as SecureStore from 'expo-secure-store';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';

import { hubIdUpgrade } from './hubId';
import { useSession } from './session';

/**
 * «Один HUB ID» после старого входа (доска Upgrade): шторка сразу после входа, если профиль
 * клуба ещё не связан с HUB ID. «Позже» — предложим снова не раньше чем через неделю.
 */
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
const key = (host: string) => `titan.upgrade.${host.replace(/[^A-Za-z0-9._-]/g, '_')}`;

export async function snoozeUpgrade(): Promise<void> {
  const host = useSession.getState().club?.host;
  if (!host) return;
  await SecureStore.setItemAsync(key(host), String(Date.now() + SNOOZE_MS)).catch(() => {});
}

async function snoozed(host: string): Promise<boolean> {
  const raw = await SecureStore.getItemAsync(key(host)).catch(() => null);
  return !!raw && Number(raw) > Date.now();
}

/** Один раз за вход: спросить сервер и, если нужно, показать предложение. */
export function useUpgradeOffer() {
  const token = useSession((s) => s.token);
  const locked = useSession((s) => s.locked);
  const host = useSession((s) => s.club?.host ?? null);
  const asked = useRef<string | null>(null);

  useEffect(() => {
    if (!token || locked || !host || asked.current === token) return;
    asked.current = token;
    void (async () => {
      if (await snoozed(host)) return;
      const status = await hubIdUpgrade.status().catch(() => null);
      if (status?.available && !status.linked) router.push('/hub-id-upgrade');
    })();
  }, [token, locked, host]);
}
