import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { api } from '@/lib/api';
import type { SessionUser } from '@/lib/session';

/**
 * HUB ID в приложении HUB: вход по номеру и паролю или через Telegram (бот Tai).
 * Сессию HUB ID меняем на обычный токен кассы клуба — тот же профиль, роль и PIN.
 */
type HubIdSession = { accessToken: string };
export type HubIdTicket = { ticketId: string; pollSecret: string; botUrl: string; expiresAt: string };
export type HubIdPoll =
  | { status: 'pending' | 'rejected' | 'expired' | 'claimed' }
  | { status: 'confirmed'; session: HubIdSession };
export type HubIdEntry = { token: string; user: SessionUser; hasPin: boolean };

const deviceName = () => `HUB · ${Device.deviceName ?? (Platform.OS === 'ios' ? 'iPhone' : 'Android')}`;

export const hubId = {
  login: (phone: string, password: string) =>
    api.post<HubIdSession>('/hub-id/v1/login', { phone, password, contour: 'mafhub', app: 'hub', deviceName: deviceName() }, { auth: false }),
  telegramStart: () =>
    api.post<HubIdTicket>('/hub-id/v1/telegram/start', { contour: 'mafhub', app: 'hub', deviceName: deviceName() }, { auth: false }),
  poll: (t: HubIdTicket) => api.post<HubIdPoll>('/hub-id/v1/tickets/poll', { ticketId: t.ticketId, secret: t.pollSecret }, { auth: false }),
  exchange: (session: HubIdSession) =>
    api.post<HubIdEntry>('/auth/hub-id/exchange', { accessToken: session.accessToken, app: 'hub' }, { auth: false }),
};

/** Ссылка на бота, если профиль клуба ещё не связан с HUB ID. */
export function linkBotUrl(data: unknown): string | null {
  const d = data as { code?: unknown; botUrl?: unknown } | null;
  return d?.code === 'needs_link' && typeof d.botUrl === 'string' ? d.botUrl : null;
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
  /** Вошли в HUB ID — связать с ним профиль, под которым работает касса. */
  link: (session: HubIdSession) => api.post<{ ok: true }>('/auth/hub-id/link', { accessToken: session.accessToken }),
};
