// Вход в My HUB через HUB ID: номер и пароль HUB ID → обычный токен приложения клуба.
// Профиль клуба берётся из склейки; гостя без профиля регистрирует анкета (ждёт подтверждения
// персонала, как при старом входе). Старый вход по номеру через бота работает как раньше.
import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { HubPasskey } from '../../modules/hub-passkey';

import { api, API_URL, ApiError } from './api';
import type { Registration } from './types';

export const HUB_ID_PAGE_URL = `${API_URL}/api/hub-id?contour=mafhub`;

interface HubIdSession { accessToken: string }
interface Exchanged { token: string }

const deviceName = () => `My HUB · ${Device.modelName ?? (Platform.OS === 'ios' ? 'iPhone' : 'Android')}`;

export function hubIdLogin(phone: string, password: string): Promise<HubIdSession> {
  return api.post<HubIdSession>('/hub-id/v1/login', { phone, password, contour: 'mafhub', app: 'club_app', deviceName: deviceName() }, { auth: false });
}

export interface HubIdTicket { ticketId: string; pollSecret: string; botUrl: string; expiresAt: string }
export type HubIdPoll =
  | { status: 'pending' | 'rejected' | 'expired' | 'claimed' }
  | { status: 'confirmed'; session: HubIdSession };

/** Вход через Telegram: билет на 5 минут, подтверждение у Tai. */
export function hubIdTelegramStart(): Promise<HubIdTicket> {
  return api.post<HubIdTicket>('/hub-id/v1/telegram/start', { contour: 'mafhub', app: 'club_app', deviceName: deviceName() }, { auth: false });
}

export function hubIdPoll(t: HubIdTicket): Promise<HubIdPoll> {
  return api.post<HubIdPoll>('/hub-id/v1/tickets/poll', { ticketId: t.ticketId, secret: t.pollSecret }, { auth: false });
}

export function hubIdExchange(accessToken: string, register?: Registration): Promise<Exchanged> {
  return api.post<Exchanged>('/auth/hub-id/exchange', { accessToken, app: 'club_app', register }, { auth: false });
}

/** Войти ключом: вызов сервера → лицо или палец → сессия HUB ID. */
export async function hubIdPasskeyLogin(): Promise<HubIdSession> {
  const { challengeId, options } = await api.post<{ challengeId: string; options: unknown }>(
    '/hub-id/v1/passkeys/login/options', { contour: 'mafhub' }, { auth: false },
  );
  const response = await HubPasskey.get(options);
  return api.post<HubIdSession>('/hub-id/v1/passkeys/login/verify', {
    challengeId, response, contour: 'mafhub', app: 'club_app', deviceName: deviceName(),
  }, { auth: false });
}

/** Есть ли у HUB ID ключ — после входа без него предлагаем создать. */
export async function hubIdHasPasskey(accessToken: string): Promise<boolean> {
  return (await api.get<{ hasPasskey: boolean }>('/hub-id/v1/me', { auth: false, bearer: accessToken })).hasPasskey;
}

/** Создать Passkey HUB ID на этом устройстве (ключ один на My HUB, MafHUB и MafBoard). */
export async function createHubIdPasskey(accessToken: string): Promise<void> {
  const options = await api.post<unknown>('/hub-id/v1/me/passkeys/options', {}, { auth: false, bearer: accessToken });
  const response = await HubPasskey.create(options);
  await api.post('/hub-id/v1/me/passkeys', { response, name: deviceName() }, { auth: false, bearer: accessToken });
}

/** Чем закончился обмен: нужна анкета или согласие в боте. */
export function hubIdOutcome(e: unknown): { code: 'no_profile' } | { code: 'needs_link'; botUrl: string | null } | null {
  if (!(e instanceof ApiError)) return null;
  const d = e.data as { code?: unknown; botUrl?: unknown } | null;
  if (d?.code === 'no_profile') return { code: 'no_profile' };
  if (d?.code === 'needs_link') return { code: 'needs_link', botUrl: typeof d.botUrl === 'string' ? d.botUrl : null };
  return null;
}

/** «Один HUB ID»: связан ли профиль клуба и чего не хватает (доска Upgrade). */
export type UpgradeStatus =
  | { available: false }
  | {
      available: true;
      linked: boolean;
      phone?: boolean;
      password?: boolean;
      passkey?: boolean;
      unlinked?: { place: string; name: string; kind: string }[];
      linkBotUrl?: string | null;
    };

export const hubIdUpgrade = {
  status: () => api.get<UpgradeStatus>('/auth/hub-id/upgrade'),
  /** Вошли в HUB ID — связать с ним профиль клуба, под которым работает приложение. */
  link: (session: HubIdSession) => api.post<{ ok: true }>('/auth/hub-id/link', { accessToken: session.accessToken }),
};

/** Вход на планшете кабинки по QR (titanresident://tablet-login?t=…&h=…). */
export interface TabletTicket { space: string; club: string | null; expiresAt: string }

export const tabletLogin = {
  get: (ticket: string) => api.get<TabletTicket>(`/resident/tablet-login/${encodeURIComponent(ticket)}`),
  answer: (ticket: string, approve: boolean) =>
    api.post<{ ok: true; status: string; space: string }>(`/resident/tablet-login/${encodeURIComponent(ticket)}`, { approve }),
};
