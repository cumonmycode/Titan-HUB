// Клуб клиента. Клиенты сквозные (одна учётка HUB ID), но бонусы, баланс и визиты — у каждого
// клуба свои, и у каждого клуба свой сервер. Клуб выбирают при регистрации: анкета уходит
// на сервер выбранного клуба, и подтверждение приходит в его HUB. Выбор запоминается —
// дальше все запросы приложения идут туда же. Не выбран — основной клуб (mafhub.pro).
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';

const HOST_KEY = 'titan_club_host';
const HOST_PATTERN = /^[a-z0-9.-]+\.[a-z]{2,}$/i;

export interface AppClub {
  id: string;
  name: string;
  host: string;
}

interface ClubState {
  /** null — основной клуб (адрес из сборки). */
  host: string | null;
  restore: () => Promise<void>;
  choose: (host: string | null) => Promise<void>;
}

export const useClub = create<ClubState>((set) => ({
  host: null,
  restore: async () => {
    const saved = await SecureStore.getItemAsync(HOST_KEY).catch(() => null);
    set({ host: saved && HOST_PATTERN.test(saved) ? saved : null });
  },
  choose: async (host) => {
    const valid = host && HOST_PATTERN.test(host) ? host : null;
    if (valid) await SecureStore.setItemAsync(HOST_KEY, valid).catch(() => {});
    else await SecureStore.deleteItemAsync(HOST_KEY).catch(() => {});
    set({ host: valid });
  },
}));
