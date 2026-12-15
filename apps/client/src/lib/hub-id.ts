// Вход в My Titan через HUB ID: номер и пароль HUB ID → обычный токен приложения клуба.
// Профиль клуба берётся из склейки; гостя без профиля регистрирует анкета (ждёт подтверждения
// персонала, как при старом входе). Старый вход по номеру через бота работает как раньше.
import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { api, API_URL, ApiError } from './api';
import type { Registration } from './types';

export const HUB_ID_PAGE_URL = `${API_URL}/api/hub-id/?contour=mafhub`;

interface HubIdSession { accessToken: string }
interface Exchanged { token: string }

const deviceName = () => `My Titan · ${Device.modelName ?? (Platform.OS === 'ios' ? 'iPhone' : 'Android')}`;

export function hubIdLogin(phone: string, password: string): Promise<HubIdSession> {
  return api.post<HubIdSession>('/hub-id/v1/login', { phone, password, contour: 'mafhub', app: 'club_app', deviceName: deviceName() }, { auth: false });
}

export function hubIdExchange(accessToken: string, register?: Registration): Promise<Exchanged> {
  return api.post<Exchanged>('/auth/hub-id/exchange', { accessToken, app: 'club_app', register }, { auth: false });
}

/** Чем закончился обмен: нужна анкета или согласие в боте. */
export function hubIdOutcome(e: unknown): { code: 'no_profile' } | { code: 'needs_link'; botUrl: string | null } | null {
  if (!(e instanceof ApiError)) return null;
  const d = e.data as { code?: unknown; botUrl?: unknown } | null;
  if (d?.code === 'no_profile') return { code: 'no_profile' };
  if (d?.code === 'needs_link') return { code: 'needs_link', botUrl: typeof d.botUrl === 'string' ? d.botUrl : null };
  return null;
}
