// Привязка планшета кодом из 4 цифр или QR (HUB ID, доска Pairing). Планшет ещё не знает
// клуба: код выдаёт mafhub.pro, сотрудник с правом «Устройства» в MafHUB вводит его и
// выбирает кабинку — сюда приходит готовая сессия планшета, без адреса клуба и PIN.
import { Image } from 'expo-image';
import { useEffect, useEffectEvent, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { api } from '@/data/api';
import { useSession, type Space } from '@/data/session';
import { T } from '@/ui/text';
import { color } from '@/ui/tokens';

/** Площадка без схемы — так хранит адреса сессия (`hostOrigin` добавит https). */
const PLATFORM = 'mafhub.pro';
const POLL_MS = 2_000;
const RENEW_MS = 3_000;
const RETRY_MS = 10_000;

type Started = { requestId: string; pollSecret: string; code: string; expiresAt: string };
type TabletSession = { token: string; space: Space; staff?: { nickname: string } | null };
type Poll =
  | { status: 'waiting' | 'expired' }
  | { status: 'confirming'; by: string | null }
  | { status: 'confirmed'; result: { kind: 'screen' | 'tablet'; host: string; club: string; label: string; session?: TabletSession } };

type View_ = { code: string | null; state: 'waiting' | 'confirming' | 'expired' | 'offline' | 'done'; by: string | null };

function deviceId(): string {
  return `tablet-${Platform.OS}-${Math.random().toString(36).slice(2, 12)}`;
}

function usePlatformPairing() {
  const [view, setView] = useState<View_>({ code: null, state: 'waiting', by: null });
  const [ticket, setTicket] = useState<Started | null>(null);
  const [id] = useState(deviceId);

  const begin = useEffectEvent(async () => {
    try {
      const t = await api.post<Started>('/pairing/start', { deviceId: id, model: 'Titan Home', app: 'tablet' }, { host: PLATFORM, auth: false });
      setTicket(t);
      setView({ code: t.code, state: 'waiting', by: null });
    } catch {
      setTicket(null);
      setView((v) => ({ ...v, state: 'offline' }));
    }
  });

  const poll = useEffectEvent(async () => {
    if (!ticket || view.state === 'done') return;
    try {
      const res = await api.post<Poll>('/pairing/poll', { requestId: ticket.requestId, pollSecret: ticket.pollSecret }, { host: PLATFORM, auth: false });
      if (res.status === 'confirming') setView((v) => ({ ...v, state: 'confirming', by: res.by }));
      if (res.status === 'expired') {
        setTicket(null);
        setView((v) => ({ ...v, state: 'expired' }));
      }
      if (res.status === 'confirmed' && res.result.kind === 'tablet' && res.result.session) {
        setView((v) => ({ ...v, state: 'done', by: res.result.label }));
        const { host, club, session } = { ...res.result, session: res.result.session };
        await useSession.getState().setClub({ host: host.replace(/^https?:\/\//, '').replace(/\/+$/, ''), slug: null, name: club });
        await useSession.getState().signIn(session.token, session.space, session.staff?.nickname ?? null);
      }
    } catch {
      /* нет связи — следующий опрос */
    }
  });

  useEffect(() => {
    if (ticket) {
      const id = setInterval(() => void poll(), POLL_MS);
      return () => clearInterval(id);
    }
    const delay = view.state === 'expired' ? RENEW_MS : view.state === 'offline' ? RETRY_MS : 0;
    const id = setTimeout(() => void begin(), delay);
    return () => clearTimeout(id);
  }, [ticket, view.state]);

  return { view, qr: view.code && view.state !== 'expired' ? `https://${PLATFORM}/api/pairing/qr?code=${view.code}&size=400` : null };
}

export function PairByCode() {
  const { view, qr } = usePlatformPairing();
  const digits = (view.code ?? '····').padEnd(4, '·').split('');
  const dim = view.state === 'expired';
  const line = {
    waiting: 'MafHUB → Управление → Экраны → «Ввести код с экрана»',
    confirming: view.by ? `Подтверждает ${view.by}…` : 'Подтверждают в MafHUB…',
    expired: 'Код истёк — новый через 3 с',
    offline: 'Нет связи с mafhub.pro — пробуем снова…',
    done: `Готово${view.by ? ` — ${view.by}` : ''}`,
  }[view.state];
  return (
    <Animated.View entering={FadeIn.duration(220)} style={styles.card}>
      <View style={{ flex: 1, gap: 12 }}>
        <T variant="overline" tone="secondary">Или кодом в MafHUB</T>
        <View style={[styles.digits, dim && { opacity: 0.35 }]}>
          {digits.map((d, i) => (
            <View key={i} style={styles.digit}><T variant="title" numeric style={{ fontSize: 34, lineHeight: 40 }}>{d}</T></View>
          ))}
        </View>
        <T variant="label" tone={view.state === 'waiting' ? 'secondary' : 'accent'}>{line}</T>
      </View>
      <View style={[styles.qrWrap, dim && { opacity: 0.35 }]}>
        {qr ? <Image source={{ uri: qr }} style={styles.qr} contentFit="contain" accessibilityLabel="QR-код привязки" /> : <View style={styles.qr} />}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: 28, padding: 20, borderRadius: 28,
    backgroundColor: 'rgba(60,38,110,0.45)', borderWidth: 1, borderColor: color.border,
  },
  digits: { flexDirection: 'row', gap: 10 },
  digit: {
    width: 56, height: 66, borderRadius: 16, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#2A1D40', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)',
  },
  qrWrap: { padding: 8, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 3, borderColor: '#D8B4FE' },
  qr: { width: 150, height: 150 },
});
