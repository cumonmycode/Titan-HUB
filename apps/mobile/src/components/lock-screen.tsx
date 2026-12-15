// Экран блокировки кассы (доска Pin, шаги 6–7). Слева — кто открывает кассу, справа —
// крупные клавиши (на iPad в альбомной ориентации — в две колонки). Верный PIN: точки
// сливаются в галочку, касса проявляется. Неверный — точки краснеют, «Осталось N попыток»;
// после 5 ошибок — пауза 5 минут с обратным отсчётом или вход с HUB ID.
// Рабочий iPad: «Другой сотрудник» → «Кто за кассой?» — плитки тех, кто уже входил здесь;
// выбрал себя, ввёл свой PIN — касса не закрывается. Личный — вместо этого «Выйти».
import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HubAvatar } from '@/components/hub-id/avatar';
import { GlassButton, TextLink } from '@/components/hub-id/buttons';
import { HubIcon } from '@/components/hub-id/icons';
import { HubMark } from '@/components/hub-id/mark';
import { PIN_LENGTH, PinDots, PinHint, PinPad, type PinDotsState, type PinKey } from '@/components/hub-id/pin';
import { Silk } from '@/components/hub-id/silk';
import { Text } from '@/components/hub-id/text';
import { HID, MOTION } from '@/components/hub-id/tokens';
import { api, ApiError } from '@/lib/api';
import { effectiveMode, roleLabel, useDevice, type RosterEntry } from '@/lib/device';
import { useSession, type SessionUser } from '@/lib/session';
import { unregisterStaffDevice } from '@/lib/staff-push';
import type { LoginResponse } from '@/lib/types';

/** Альбомный iPad: блок «кто» слева, клавиши справа. */
const WIDE = 900;
const DONE_HOLD_MS = 300;

type PinErrorData = { remaining?: number; retryAfter?: number };

function attemptsText(n: number): string {
  const word = n % 10 === 1 && n % 100 !== 11 ? 'попытка' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'попытки' : 'попыток';
  return `Осталось ${n} ${word}`;
}

function pauseText(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = String(sec % 60).padStart(2, '0');
  return `Пауза ${m}:${s} — или войдите с HUB ID`;
}

/** Секунды до конца паузы, тикают раз в секунду. */
function useCountdown(until: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);
  return until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0;
}

interface LockScreenProps {
  biometrics: boolean;
  onBiometrics: () => void;
  onUnlocked: () => void;
}

export function LockScreen({ biometrics, onBiometrics, onUnlocked }: LockScreenProps) {
  const user = useSession((s) => s.user);
  const club = useSession((s) => s.club);
  const mode = useDevice((s) => s.mode);
  const roster = useDevice((s) => s.roster);
  const faceOn = useDevice((s) => s.biometrics);
  const work = effectiveMode(mode) === 'work';
  const [target, setTarget] = useState<SessionUser | null>(user);
  const [picking, setPicking] = useState(false);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = width >= WIDE;

  const forgot = () => {
    useDevice.getState().setPinReset(true);
    void unregisterStaffDevice().finally(() => useSession.getState().signOut());
  };
  const newcomer = () => void unregisterStaffDevice().finally(() => useSession.getState().signOut());
  const choose = (entry: RosterEntry) => {
    setTarget(entry);
    setPicking(false);
  };

  const others = roster.filter((r) => r.id !== user?.id);
  const tiles: RosterEntry[] = user ? [{ ...user, lastAt: 0 }, ...others] : others;
  const showFace = biometrics && faceOn && (!work || target?.id === user?.id);

  return (
    <View style={StyleSheet.absoluteFill}>
      <Silk />
      <View style={[styles.status, { top: insets.top + 8 }]}>
        <HubIcon name="lock" size={12} color={HID.label} />
        <Text style={styles.statusText}>Заблокировано</Text>
      </View>
      <ScrollView
        contentContainerStyle={[styles.scroll, wide && styles.scrollWide, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24 }]}
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
        {picking ? (
          <Roster tiles={tiles} current={target?.id ?? null} onPick={choose} onNew={newcomer} onBack={() => setPicking(false)} />
        ) : (
          <PinEntry
            key={target?.id ?? 'none'}
            target={target}
            clubName={club?.name ?? 'MafHUB'}
            wide={wide}
            showFace={showFace}
            onFace={onBiometrics}
            switchLabel={work ? 'Другой сотрудник' : 'Выйти'}
            onSwitch={work ? () => setPicking(true) : newcomer}
            onForgot={forgot}
            onUnlocked={onUnlocked}
          />
        )}
      </ScrollView>
    </View>
  );
}

interface PinEntryProps {
  target: SessionUser | null;
  clubName: string;
  wide: boolean;
  showFace: boolean;
  onFace: () => void;
  switchLabel: string;
  onSwitch: () => void;
  onForgot: () => void;
  onUnlocked: () => void;
}

function PinEntry({ target, clubName, wide, showFace, onFace, switchLabel, onSwitch, onForgot, onUnlocked }: PinEntryProps) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [dots, setDots] = useState<PinDotsState>('idle');
  const [shakeKey, setShakeKey] = useState(0);
  const [hint, setHint] = useState<string | null>(null);
  const [pausedUntil, setPausedUntil] = useState<number | null>(null);
  const left = useCountdown(pausedUntil);
  const paused = left > 0;

  const failed = (error: unknown) => {
    setPin('');
    setDots('error');
    setShakeKey((k) => k + 1);
    setTimeout(() => setDots('idle'), MOTION.shake + 200);
    const data = (error instanceof ApiError ? error.data : null) as PinErrorData | null;
    if (data?.retryAfter) {
      setPausedUntil(Date.now() + data.retryAfter * 1000);
      setHint(null);
    } else if (typeof data?.remaining === 'number') {
      setHint(`Неверный PIN. ${attemptsText(data.remaining)}`);
    } else {
      setHint(error instanceof ApiError && error.status === 401 ? 'Неверный PIN' : error instanceof Error ? error.message : 'Нет связи — попробуйте ещё раз');
    }
  };

  const verify = async (code: string) => {
    setBusy(true);
    try {
      // userId — проверяем PIN именно этого сотрудника, а не любого в клубе.
      const res = await api.post<LoginResponse>('/auth/login/pin', { pin: code, userId: target?.id }, { auth: false });
      setDots('done');
      const current = useSession.getState().user;
      // Смена сотрудника на рабочем iPad: уведомления — уже новому.
      if (current && current.id !== res.user.id) await unregisterStaffDevice();
      await useDevice.getState().remember(res.user);
      setTimeout(() => {
        void useSession.getState().signIn(res.token, res.user).then(onUnlocked);
      }, DONE_HOLD_MS);
    } catch (error) {
      failed(error);
    } finally {
      setBusy(false);
    }
  };

  const onKey = (key: PinKey) => {
    if (busy || paused || dots !== 'idle') return;
    if (key === 'delete') {
      setPin((p) => p.slice(0, -1));
      return;
    }
    if (pin.length >= PIN_LENGTH) return;
    const next = pin + key;
    setPin(next);
    if (next.length === PIN_LENGTH) void verify(next);
  };

  const name = target?.nickname;
  return (
    <View style={[styles.entry, wide && styles.entryWide]}>
      <Animated.View entering={FadeInDown.duration(MOTION.enter * 2).easing(MOTION.ease)} style={[styles.who, wide && styles.whoWide]}>
        <HubMark size={30} />
        <HubAvatar name={name} size={wide ? 104 : 88} />
        <Text accessibilityRole="header" style={styles.title}>{name ? `${name}, введите PIN` : 'Введите PIN'}</Text>
        <Text style={styles.sub}>{clubName}</Text>
        <PinDots filled={busy ? PIN_LENGTH : pin.length} state={dots} shakeKey={shakeKey} />
        <PinHint text={paused ? pauseText(left) : hint} tone="error" />
        <View style={styles.actions}>
          {showFace ? <GlassButton label={Platform.OS === 'ios' ? 'Face ID' : 'Отпечаток'} icon="face" onPress={onFace} height={42} /> : null}
          <GlassButton label={switchLabel} icon={switchLabel === 'Выйти' ? 'logout' : 'user'} onPress={onSwitch} height={42} />
        </View>
        <TextLink label="Забыли PIN? Войти с HUB ID" muted onPress={onForgot} />
      </Animated.View>
      <Animated.View entering={FadeIn.delay(80).duration(MOTION.enter * 2)} style={styles.padWrap}>
        <PinPad onKey={onKey} disabled={busy || paused} canDelete={pin.length > 0} size={wide ? 78 : 68} />
      </Animated.View>
    </View>
  );
}

interface RosterProps {
  tiles: RosterEntry[];
  current: string | null;
  onPick: (e: RosterEntry) => void;
  onNew: () => void;
  onBack: () => void;
}

function Roster({ tiles, current, onPick, onNew, onBack }: RosterProps) {
  return (
    <Animated.View entering={FadeInDown.duration(MOTION.enter).easing(MOTION.ease)} style={styles.roster}>
      <Text accessibilityRole="header" style={styles.title}>Кто за кассой?</Text>
      <Text style={styles.sub}>Те, кто уже входил на этом iPad</Text>
      <View style={styles.grid}>
        {tiles.map((t, i) => (
          <Animated.View key={t.id} entering={FadeInDown.delay(i * 40).duration(MOTION.enter)} layout={LinearTransition.duration(MOTION.move)} style={styles.tileCell}>
            <Pressable
              onPress={() => onPick(t)}
              accessibilityRole="button"
              accessibilityLabel={`${t.nickname}, ${roleLabel(t.role)}`}
              style={({ pressed }) => [styles.tile, t.id === current && styles.tileActive, pressed && styles.tilePressed]}
            >
              <HubAvatar name={t.nickname} size={46} glow={t.id === current} />
              <Text style={styles.tileName} numberOfLines={1}>{t.nickname}</Text>
              <Text style={styles.tileRole}>{roleLabel(t.role)}</Text>
            </Pressable>
          </Animated.View>
        ))}
      </View>
      <Pressable onPress={onNew} accessibilityRole="button" style={({ pressed }) => [styles.newcomer, pressed && styles.tilePressed]}>
        <HubMark size={20} animated={false} />
        <Text style={styles.newcomerText}>Новый сотрудник — войти с HUB ID</Text>
      </Pressable>
      <TextLink label="Назад" muted onPress={onBack} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  status: { position: 'absolute', right: 20, zIndex: 2, flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusText: { color: HID.label, fontSize: 12.5, fontWeight: '600' },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22 },
  scrollWide: { paddingHorizontal: 48 },
  entry: { alignItems: 'center', gap: 22, width: '100%', maxWidth: 420 },
  entryWide: { flexDirection: 'row', justifyContent: 'space-evenly', maxWidth: 980 },
  who: { alignItems: 'center', gap: 10 },
  whoWide: { flex: 1 },
  title: { color: HID.text, fontSize: 24, fontWeight: '800', textAlign: 'center', letterSpacing: -0.3, marginTop: 4 },
  sub: { color: HID.muted, fontSize: 13.5, textAlign: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 4 },
  padWrap: { alignItems: 'center' },
  roster: { alignItems: 'center', gap: 12, width: '100%', maxWidth: 440 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 8, alignSelf: 'stretch' },
  tileCell: { width: '47%' },
  tile: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 16,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  tileActive: { borderColor: 'rgba(196,181,253,0.7)', backgroundColor: 'rgba(118,69,243,0.16)' },
  tilePressed: { transform: [{ scale: 0.97 }] },
  tileName: { color: HID.text, fontSize: 15, fontWeight: '700', maxWidth: '90%' },
  tileRole: { color: HID.muted, fontSize: 12 },
  newcomer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'stretch',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(196,181,253,0.45)',
    marginTop: 4,
  },
  newcomerText: { color: HID.lilacSoft, fontSize: 14, fontWeight: '600' },
});
