import * as SecureStore from 'expo-secure-store';
import { Dimensions, Platform } from 'react-native';
import { create } from 'zustand';

import type { SessionUser } from './session';

/**
 * Устройство кассы (HUB ID, доска Pin):
 * - «Личный» — касса только владельца устройства: на блокировке «Выйти»;
 * - «Рабочий» — общий для смены: на блокировке «Кто за кассой?» — плитки тех, кто уже
 *   входил на этом iPad; каждый вводит свой PIN, касса не закрывается.
 * Спрашиваем один раз на iPad после первого входа; телефон всегда личный.
 * Сотрудники на плитках — только то, что уже показывалось на этом устройстве (ник, роль);
 * PIN проверяет сервер (/auth/login/pin с userId).
 */

export type DeviceMode = 'personal' | 'work';

export type RosterEntry = SessionUser & { lastAt: number };

const SETTINGS_KEY = 'titan.device';
const rosterKey = (host: string) => `titan.roster.${host.replace(/[^A-Za-z0-9._-]/g, '_')}`;
const ROSTER_MAX = 12;
const STORE: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

/** Короткая сторона экрана от 600 pt — планшет (iPad, планшет Android). */
const TABLET_MIN_SIDE = 600;

export function isTablet(): boolean {
  if (Platform.OS === 'ios') return Platform.isPad;
  const { width, height } = Dimensions.get('window');
  return Math.min(width, height) >= TABLET_MIN_SIDE;
}

type Settings = { mode: DeviceMode | null; biometrics: boolean };

type DeviceState = Settings & {
  hydrated: boolean;
  roster: RosterEntry[];
  host: string | null;
  /** «Забыли PIN?»: после входа через HUB ID сразу «Придумайте новый PIN». */
  pinReset: boolean;
  hydrate: (host: string | null) => Promise<void>;
  setMode: (mode: DeviceMode) => Promise<void>;
  setBiometrics: (on: boolean) => Promise<void>;
  remember: (user: SessionUser) => Promise<void>;
  forget: (userId: string) => Promise<void>;
  setPinReset: (on: boolean) => void;
};

async function readJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await SecureStore.getItemAsync(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

async function writeJson(key: string, value: unknown) {
  await SecureStore.deleteItemAsync(key).catch(() => {});
  await SecureStore.setItemAsync(key, JSON.stringify(value), STORE).catch(() => {});
}

/** Режим, по которому работает касса сейчас: телефон — всегда личный. */
export function effectiveMode(mode: DeviceMode | null): DeviceMode {
  return isTablet() && mode === 'work' ? 'work' : 'personal';
}

export const useDevice = create<DeviceState>()((set, get) => ({
  hydrated: false,
  mode: null,
  biometrics: true,
  roster: [],
  host: null,
  pinReset: false,

  hydrate: async (host) => {
    if (get().hydrated && get().host === host) return;
    const settings = await readJson<Settings>(SETTINGS_KEY);
    const roster = host ? ((await readJson<RosterEntry[]>(rosterKey(host))) ?? []) : [];
    set({
      hydrated: true,
      host,
      mode: settings?.mode ?? null,
      biometrics: settings?.biometrics ?? true,
      roster: Array.isArray(roster) ? roster : [],
    });
  },

  setMode: async (mode) => {
    set({ mode });
    await writeJson(SETTINGS_KEY, { mode, biometrics: get().biometrics } satisfies Settings);
  },

  setBiometrics: async (biometrics) => {
    set({ biometrics });
    await writeJson(SETTINGS_KEY, { mode: get().mode, biometrics } satisfies Settings);
  },

  remember: async (user) => {
    const { host } = get();
    if (!host || !user.id) return;
    const next = [{ ...user, lastAt: Date.now() }, ...get().roster.filter((e) => e.id !== user.id)].slice(0, ROSTER_MAX);
    set({ roster: next });
    await writeJson(rosterKey(host), next);
  },

  forget: async (userId) => {
    const { host } = get();
    const next = get().roster.filter((e) => e.id !== userId);
    set({ roster: next });
    if (host) await writeJson(rosterKey(host), next);
  },

  setPinReset: (pinReset) => set({ pinReset }),
}));

/** Роль сотрудника по-русски — подпись на плитке. */
export function roleLabel(role: string): string {
  if (role === 'owner') return 'владелец';
  if (role === 'admin') return 'админ';
  if (role === 'staff') return 'сотрудник';
  return role;
}
