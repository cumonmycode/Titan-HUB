// Вход по номеру, последний шаг: подтверждение у Tai в Telegram (доска Telegram, шаг 4).
// Пока клиент в боте, экран ждёт подтверждения (опрос — в app/login.tsx).
import { HubScreen } from '@/components/hub-id/layout';
import { TelegramWait } from '@/components/hub-id/telegram-wait';
import type { PendingLogin } from '@/lib/login-flow';

import { BackCorner, MyHubHero } from './my-hub-hero';

export type ConfirmState = 'waiting' | 'rejected' | 'expired';

/** Запрос входа у Tai живёт 15 минут. */
const CONFIRM_MS = 15 * 60 * 1000;

interface ConfirmStepProps {
  pending: PendingLogin;
  state: ConfirmState;
  /** Бот уже открыт по ссылке (или клиент нажал кнопку). */
  waiting: boolean;
  note: string | null;
  onOpenBot: () => void;
  onRestart: () => void;
  onChangePhone: () => void;
}

export function ConfirmStep({ pending, state, waiting, note, onOpenBot, onRestart, onChangePhone }: ConfirmStepProps) {
  const register = pending.mode === 'register';
  const yes = register ? '«✅ Да, подтвердить»' : '«✅ Да»';
  return (
    <HubScreen hero={<MyHubHero sub={`Подтверждение для ${pending.phone}`} />} stepKey="confirm" corner={<BackCorner onBack={onChangePhone} />}>
      <TelegramWait
        phase={state}
        opened={waiting}
        expiresAt={Date.parse(pending.expiresAt)}
        totalMs={CONFIRM_MS}
        title={register ? 'Подтвердите регистрацию' : 'Подтвердите вход'}
        hint={`Бот @${pending.botUsername}: нажмите ${yes}, затем «Открыть приложение».`}
        note={note ? `${note}.` : null}
        onOpen={onOpenBot}
        onRetry={onRestart}
        onCancel={onChangePhone}
        cancelLabel="Изменить номер"
      />
    </HubScreen>
  );
}
