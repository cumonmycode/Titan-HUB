// Вход гостя на планшете кабинки (HUB ID, решение 6): планшет показывает QR
// titanresident://tablet-login?t=<билет>&h=<клуб>; камера открывает My HUB, гость
// подтверждает «Войти» — на планшете появляются его имя и любимое (без бонусов и баланса).
// Выход сам: при закрытии чека или через 15 минут без гостей за столом.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { HubAvatar } from '@/components/hub-id/avatar';
import { GlassButton, PillButton } from '@/components/hub-id/buttons';
import { HubIcon } from '@/components/hub-id/icons';
import { HubMark } from '@/components/hub-id/mark';
import { HubScreen, HubTitle } from '@/components/hub-id/layout';
import { Text } from '@/components/hub-id/text';
import { HID, MOTION } from '@/components/hub-id/tokens';
import { ApiError, clubApiUrl } from '@/lib/api';
import { tabletLogin, type TabletTicket } from '@/lib/hub-id';
import { useWallet } from '@/lib/queries';

type State =
  | { kind: 'loading' }
  | { kind: 'ask'; ticket: TabletTicket }
  | { kind: 'done'; space: string; approved: boolean }
  | { kind: 'error'; text: string };

const TICKET = /^[A-Za-z0-9_-]{8,64}$/;

export default function TabletLoginScreen() {
  const params = useLocalSearchParams<{ t?: string; h?: string }>();
  const ticket = typeof params.t === 'string' && TICKET.test(params.t) ? params.t : null;
  const host = typeof params.h === 'string' ? params.h.toLowerCase() : null;
  const { data: wallet } = useWallet();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const load = useEffectEvent(async () => {
    if (!ticket) {
      setState({ kind: 'error', text: 'Код не распознан — отсканируйте QR на планшете ещё раз' });
      return;
    }
    // Билет одного клуба приложение другого клуба не принимает.
    if (host && host !== new URL(clubApiUrl()).host) {
      setState({ kind: 'error', text: 'Этот планшет в другом клубе — войдите в него в My HUB этого клуба' });
      return;
    }
    try {
      setState({ kind: 'ask', ticket: await tabletLogin.get(ticket) });
    } catch (e) {
      setState({ kind: 'error', text: e instanceof ApiError ? e.message : 'Нет связи — попробуйте ещё раз' });
    }
  });

  useEffect(() => {
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, []);

  const answer = async (approve: boolean) => {
    if (!ticket || busy) return;
    setBusy(approve ? 'yes' : 'no');
    try {
      const res = await tabletLogin.answer(ticket, approve);
      setState({ kind: 'done', space: res.space, approved: approve });
    } catch (e) {
      setState({ kind: 'error', text: e instanceof ApiError ? e.message : 'Нет связи — попробуйте ещё раз' });
    } finally {
      setBusy(null);
    }
  };

  const hero = (
    <View style={styles.hero}>
      <View style={styles.pair}>
        <HubAvatar name={wallet?.profile.nickname} size={72} />
        <View style={styles.dots}>
          {[0, 1, 2].map((i) => <Animated.View key={i} entering={FadeIn.delay(200 + i * 120).duration(MOTION.enter)} style={styles.dot} />)}
        </View>
        <View style={styles.tablet}><HubIcon name="tablet" size={30} color={HID.lilacSoft} /></View>
      </View>
      <HubMark size={26} />
    </View>
  );

  if (state.kind === 'loading') {
    return (
      <HubScreen hero={hero} stepKey="loading">
        <View style={styles.loading}><ActivityIndicator color={HID.lilac} /></View>
      </HubScreen>
    );
  }

  if (state.kind === 'error') {
    return (
      <HubScreen hero={hero} stepKey="error">
        <HubTitle text="Не получилось" sub={state.text} center />
        <PillButton label="Понятно" onPress={close} />
      </HubScreen>
    );
  }

  if (state.kind === 'done') {
    return (
      <HubScreen hero={hero} stepKey="done">
        {state.approved ? (
          <Animated.View entering={ZoomIn.duration(MOTION.enter * 2).easing(MOTION.ease)} style={styles.check}>
            <HubIcon name="check" size={26} color={HID.ink} />
          </Animated.View>
        ) : null}
        <HubTitle
          text={state.approved ? 'Вы за столом' : 'Вход отменён'}
          sub={state.approved ? `«${state.space}» показывает ваше имя и любимое. Выйдем сами, когда закроют чек.` : 'На планшет никто не вошёл.'}
          center
        />
        <PillButton label="Готово" onPress={close} />
      </HubScreen>
    );
  }

  return (
    <HubScreen hero={hero} stepKey="ask">
      <HubTitle text="Войти на планшете" accent={`«${state.ticket.space}»?`} sub={state.ticket.club ? `${state.ticket.club} · без бонусов и баланса на экране` : 'Без бонусов и баланса на экране'} center />
      <View style={styles.note}>
        <HubIcon name="shield" size={14} color={HID.muted} />
        <Text style={styles.noteText}>Выйдем сами при закрытии чека или через 15 минут без вас</Text>
      </View>
      <PillButton label="Войти" arrow loading={busy === 'yes'} onPress={() => void answer(true)} />
      <GlassButton label="Это не я" loading={busy === 'no'} onPress={() => void answer(false)} />
    </HubScreen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 16 },
  pair: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: HID.lilac },
  tablet: {
    width: 72,
    height: 72,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(118,69,243,0.24)',
    borderWidth: 1,
    borderColor: 'rgba(196,181,253,0.4)',
  },
  loading: { paddingVertical: 40, alignItems: 'center' },
  check: {
    alignSelf: 'center',
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    experimental_backgroundImage: 'linear-gradient(135deg, #E9D5FF 0%, #C4B5FD 100%)',
    boxShadow: '0 0 26px rgba(196,181,253,0.7)',
  },
  note: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  noteText: { color: HID.muted, fontSize: 12.5, textAlign: 'center', flexShrink: 1 },
});
