// Опрос билета входа: раз в 2 секунды и сразу, когда приложение вернулось из Telegram.
// Новый запрос не уходит, пока не ответил предыдущий.
import { useEffect, useEffectEvent, useRef } from 'react';
import { AppState } from 'react-native';

const POLL_MS = 2000;

export function usePoll(active: boolean, tick: () => Promise<void>): void {
  const busy = useRef(false);
  const run = useEffectEvent(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      await tick();
    } catch {
      // Сеть моргнула — спросим на следующем тике.
    } finally {
      busy.current = false;
    }
  });

  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => void run(), POLL_MS);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void run(); });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [active]);
}
