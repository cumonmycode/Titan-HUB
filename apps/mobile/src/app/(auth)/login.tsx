import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/text';
import { PinDots, PinPad, type PinKey } from '@/components/pin-pad';
import { HubIdLogin, type Authorized } from '@/components/hub-id-login';
import { api, ApiError } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { hostOrigin, useSession, type SessionUser } from '@/lib/session';
import { colors, space, type } from '@/lib/theme';

const PIN_LENGTH = 4;

type Pending = { token: string; user: SessionUser };

/**
 * Вход в MafHUB на устройстве — через HUB ID (номер и пароль или Telegram) или
 * по-старому через Tai. Нет PIN — сразу придумываем его: дальше касса
 * открывается по Face ID или этому PIN.
 */
export default function LoginScreen() {
  const club = useSession((s) => s.club);
  const [pending, setPending] = useState<Pending | null>(null);
  const authorized = async (a: Authorized) => {
    if (a.hasPin) await useSession.getState().signIn(a.token, a.user);
    else setPending({ token: a.token, user: a.user });
  };

  const changeClub = () => {
    Alert.alert('Сменить клуб?', `Сейчас выбран ${club?.name ?? 'клуб'} (${club?.host}).`, [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Сменить', onPress: () => void useSession.getState().forgetClub() },
    ]);
  };

  if (!pending) {
    return (
      <HubIdLogin
        clubName={club?.name ?? 'MafHUB'}
        hubIdPage={`${hostOrigin(club?.host ?? 'mafhub.pro')}/api/hub-id?contour=mafhub`}
        onAuthorized={authorized}
        onChangeClub={changeClub}
      />
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <PinSetup pending={pending} />
    </SafeAreaView>
  );
}

/** Первый вход: PIN, которым касса будет разблокироваться (вместе с Face ID). */
function PinSetup({ pending }: { pending: Pending }) {
  const [first, setFirst] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const finish = async (code: string) => {
    setBusy(true);
    try {
      await api.post('/auth/pin/set', { pin: code }, { token: pending.token });
      haptic.success();
      await useSession.getState().signIn(pending.token, pending.user);
    } catch (e) {
      haptic.error();
      setFirst(null);
      setPin('');
      setShakeKey((k) => k + 1);
      setError(e instanceof ApiError ? e.message : 'Не удалось сохранить PIN');
    } finally {
      setBusy(false);
    }
  };

  const onKey = (key: PinKey) => {
    if (busy) return;
    if (key === 'delete') {
      setPin((p) => p.slice(0, -1));
      return;
    }
    if (pin.length >= PIN_LENGTH) return;
    const next = pin + key;
    setPin(next);
    if (next.length < PIN_LENGTH) return;
    if (!first) {
      setFirst(next);
      setPin('');
      setError(null);
    } else if (first === next) {
      void finish(next);
    } else {
      haptic.error();
      setFirst(null);
      setPin('');
      setShakeKey((k) => k + 1);
      setError('PIN не совпал — придумайте заново');
    }
  };

  return (
    <View style={styles.block}>
      <Text style={[type.subhead, styles.secondary]}>{pending.user.nickname}</Text>
      <Text style={[type.title2, styles.title]}>{first ? 'Повторите PIN' : 'Придумайте PIN'}</Text>
      <Text style={[type.body, styles.secondary, styles.center]}>4 цифры — для разблокировки кассы, если Face ID не сработал.</Text>
      <PinDots length={PIN_LENGTH} filled={busy ? PIN_LENGTH : pin.length} shakeKey={shakeKey} />
      {error && <Text style={[type.subhead, styles.error]}>{error}</Text>}
      <PinPad onKey={onKey} disabled={busy} canDelete={pin.length > 0} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'space-evenly',
    alignItems: 'center',
    paddingHorizontal: space.xl,
  },
  block: { alignItems: 'center', gap: space.md, alignSelf: 'stretch' },
  title: { color: colors.label },
  secondary: { color: colors.secondaryLabel },
  center: { textAlign: 'center' },
  error: { color: colors.red, textAlign: 'center' },
});
