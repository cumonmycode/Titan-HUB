// Passkey HUB ID (mafhub.pro) в приложении: вход и создание ключа системой (iOS).
// JSON-опции сервера → ответ WebAuthn JSON, как у браузера. На Android модуля нет — там ключ
// создаётся на странице HUB ID. Копия этого модуля — apps/mobile/modules/hub-passkey (держать одинаковыми).
import { requireOptionalNativeModule } from 'expo';

interface NativeHubPasskey {
  isSupported(): boolean;
  create(optionsJSON: string): Promise<string>;
  get(optionsJSON: string): Promise<string>;
}

const native = requireOptionalNativeModule<NativeHubPasskey>('HubPasskey');

/** Человек сам закрыл окно ключа — это не ошибка. */
export function isPasskeyCancel(e: unknown): boolean {
  return (e as { code?: unknown } | null)?.code === 'ERR_PASSKEY_CANCELLED';
}

export const HubPasskey = {
  available: !!native && native.isSupported(),
  /** Создать ключ: опции /hub-id/v1/me/passkeys/options → ответ для /hub-id/v1/me/passkeys. */
  create: async (options: unknown): Promise<unknown> => {
    if (!native) throw new Error('Passkey недоступен на этом устройстве');
    return JSON.parse(await native.create(JSON.stringify(options))) as unknown;
  },
  /** Войти: опции /hub-id/v1/passkeys/login/options → ответ для …/login/verify. */
  get: async (options: unknown): Promise<unknown> => {
    if (!native) throw new Error('Passkey недоступен на этом устройстве');
    return JSON.parse(await native.get(JSON.stringify(options))) as unknown;
  },
};
