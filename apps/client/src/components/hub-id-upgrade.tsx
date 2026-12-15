// «Один HUB ID» (доска Upgrade): человек вошёл по-старому — заботливо доводим до HUB ID
// только недостающими шагами. 1) предложение (знак вращается, иконки продуктов веером),
// 2) вход в HUB ID (Telegram или номер с паролем), 3) «Осталось N шагов» с кольцом
// прогресса, 4) связать профили клубов и MafBoard в боте, 5) «HUB ID готов».
// Старый вход продолжает работать; «Позже» — шторка закрывается до следующей недели.
import { useEffect, useState } from 'react';
import { Image, Linking, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withTiming, ZoomIn } from 'react-native-reanimated';

import { HubAvatar } from '@/components/hub-id/avatar';
import { GlassButton, PillButton, TelegramButton, TextLink } from '@/components/hub-id/buttons';
import { ErrorLine, HubField, useShake } from '@/components/hub-id/field';
import { HubIcon } from '@/components/hub-id/icons';
import { HubMark } from '@/components/hub-id/mark';
import { HubScreen, HubTitle, OrDivider } from '@/components/hub-id/layout';
import { TelegramWait, type TelegramPhase } from '@/components/hub-id/telegram-wait';
import { Text } from '@/components/hub-id/text';
import { formatDigits, HID, MOTION, nationalDigits } from '@/components/hub-id/tokens';
import { usePoll } from '@/components/hub-id/use-poll';
import { ApiError } from '@/lib/api';
import { hubIdLogin, hubIdPoll, hubIdTelegramStart, hubIdUpgrade, type HubIdTicket, type UpgradeStatus } from '@/lib/hub-id';

const LOGO = require('../../assets/images/hub-id/myhub-logo.png');

type Ready = Extract<UpgradeStatus, { available: true }>;
type Mode =
  | { kind: 'offer' }
  | { kind: 'signin' }
  | { kind: 'tg'; ticket: HubIdTicket; expiresAt: number; phase: TelegramPhase }
  | { kind: 'steps'; status: Ready }
  | { kind: 'done' };

const message = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

interface HubIdUpgradeProps {
  nickname: string | null;
  clubName: string;
  /** Страница HUB ID клуба: там создаётся ключ входа по лицу. */
  hubIdPage: string;
  onLater: () => void;
  onClose: () => void;
}

export function HubIdUpgrade({ nickname, clubName, hubIdPage, onLater, onClose }: HubIdUpgradeProps) {
  const [mode, setMode] = useState<Mode>({ kind: 'offer' });
  const [digits, setDigits] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'password' | 'telegram' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const shake = useShake(shakeKey);

  const fail = (e: unknown, fallback: string) => {
    setError(message(e, fallback));
    setShakeKey((k) => k + 1);
  };

  /** Сессия HUB ID → связать профиль клуба → что ещё не хватает. */
  const linkWith = async (accessToken: string) => {
    await hubIdUpgrade.link({ accessToken });
    const status = await hubIdUpgrade.status();
    if (!status.available) {
      setMode({ kind: 'done' });
      return;
    }
    const left = !status.passkey || !!status.unlinked?.length;
    setMode(left ? { kind: 'steps', status } : { kind: 'done' });
  };

  const submit = async () => {
    if (busy) return;
    if (digits.length < 10 || !password) {
      setError(digits.length < 10 ? 'Введите номер полностью' : 'Введите пароль HUB ID');
      setShakeKey((k) => k + 1);
      return;
    }
    setBusy('password');
    setError(null);
    try {
      const session = await hubIdLogin(`+7${digits}`, password);
      await linkWith(session.accessToken);
    } catch (e) {
      fail(e, 'Не удалось войти в HUB ID');
    } finally {
      setBusy(null);
    }
  };

  const telegram = async () => {
    if (busy) return;
    setBusy('telegram');
    setError(null);
    try {
      const ticket = await hubIdTelegramStart();
      setMode({ kind: 'tg', ticket, expiresAt: Date.parse(ticket.expiresAt), phase: 'waiting' });
      await Linking.openURL(ticket.botUrl);
    } catch (e) {
      setMode({ kind: 'signin' });
      fail(e, 'Не удалось открыть Telegram');
    } finally {
      setBusy(null);
    }
  };

  usePoll(mode.kind === 'tg' && mode.phase === 'waiting', async () => {
    if (mode.kind !== 'tg') return;
    try {
      const r = await hubIdPoll(mode.ticket);
      if (r.status === 'confirmed') { await linkWith(r.session.accessToken); return; }
      if (r.status === 'rejected') setMode({ ...mode, phase: 'rejected' });
      else if (r.status !== 'pending') setMode({ ...mode, phase: 'expired' });
    } catch (e) {
      if (!(e instanceof ApiError) || e.status === 0) throw e;
      setMode({ kind: 'signin' });
      fail(e, 'Не удалось связать профиль');
    }
  });

  const hero = <ProductFan />;

  if (mode.kind === 'done') {
    return (
      <HubScreen hero={hero} stepKey="done">
        <DoneView nickname={nickname} onClose={onClose} />
      </HubScreen>
    );
  }

  if (mode.kind === 'steps') {
    return (
      <HubScreen hero={hero} stepKey="steps">
        <StepsView status={mode.status} hubIdPage={hubIdPage} onDone={() => setMode({ kind: 'done' })} />
      </HubScreen>
    );
  }

  if (mode.kind === 'tg') {
    return (
      <HubScreen hero={hero} stepKey="tg">
        <TelegramWait
          phase={mode.phase}
          opened
          expiresAt={mode.expiresAt}
          hint="Нажмите «Да, это я» у Tai и вернитесь в приложение."
          onOpen={() => void Linking.openURL(mode.ticket.botUrl)}
          onRetry={() => { setMode({ kind: 'signin' }); void telegram(); }}
          onCancel={() => setMode({ kind: 'signin' })}
        />
      </HubScreen>
    );
  }

  if (mode.kind === 'signin') {
    return (
      <HubScreen hero={hero} stepKey="signin">
        <HubTitle text="Войдите в" accent="HUB ID" sub="Нет HUB ID — Tai создаст его по номеру из Telegram" center />
        <TelegramButton label="Через Telegram" loading={busy === 'telegram'} onPress={() => void telegram()} />
        <OrDivider text="ИЛИ НОМЕР И ПАРОЛЬ" />
        <Animated.View style={[styles.fields, shake]}>
          <HubField
            label="Телефон"
            icon="phone"
            prefix="+7"
            value={formatDigits(digits)}
            onChangeText={(t) => setDigits(nationalDigits(t))}
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            autoComplete="tel"
            placeholder="999 123-45-67"
          />
          <HubField
            label="Пароль HUB ID"
            icon="lock"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            textContentType="password"
            autoComplete="current-password"
            returnKeyType="go"
            onSubmitEditing={() => void submit()}
          />
        </Animated.View>
        <ErrorLine text={error} />
        <GlassButton label="Войти и связать" icon="link" loading={busy === 'password'} onPress={() => void submit()} />
        <View style={styles.center}><TextLink label="Позже" muted onPress={onLater} /></View>
      </HubScreen>
    );
  }

  return (
    <HubScreen hero={hero} stepKey="offer">
      <HubTitle
        text="Один"
        accent="HUB ID"
        sub={`Мы нашли ваш профиль в ${clubName}. Один вход для MafBoard, My HUB и клуба — с вашей историей.`}
        center
      />
      <PillButton label="Настроить за минуту" arrow onPress={() => setMode({ kind: 'signin' })} />
      <GlassButton label="Позже" onPress={onLater} />
    </HubScreen>
  );
}

/** Знак HUB ID вращается, иконки продуктов раскладываются веером. */
function ProductFan() {
  const open = useSharedValue(0);
  useEffect(() => {
    open.set(withTiming(1, { duration: MOTION.enter * 3, easing: MOTION.ease }));
  }, [open]);
  const left = useAnimatedStyle(() => ({ transform: [{ translateX: -64 * open.value }, { rotate: `${-12 * open.value}deg` }], opacity: open.value }));
  const right = useAnimatedStyle(() => ({ transform: [{ translateX: 64 * open.value }, { rotate: `${12 * open.value}deg` }], opacity: open.value }));
  return (
    <View style={styles.fan} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.fanItem, left]}><Image source={LOGO} style={styles.fanLogo} /></Animated.View>
      <Animated.View style={[styles.fanItem, right]}><View style={styles.fanBadge}><HubIcon name="user" size={22} color={HID.lilacSoft} /></View></Animated.View>
      <View style={styles.fanCenter}><HubMark size={48} /></View>
    </View>
  );
}

function ProgressRing({ done, total }: { done: number; total: number }) {
  return (
    <View style={styles.ring}>
      <Text style={styles.ringText}>{`${done}/${total}`}</Text>
    </View>
  );
}

interface StepRowProps {
  title: string;
  sub: string;
  state: 'done' | 'current' | 'todo';
}

function StepRow({ title, sub, state }: StepRowProps) {
  return (
    <View style={styles.stepRow}>
      <View style={[styles.stepDot, state === 'done' && styles.stepDone, state === 'current' && styles.stepCurrent]}>
        {state === 'done' ? <HubIcon name="check" size={12} color={HID.ink} /> : null}
      </View>
      <View style={styles.flex}>
        <Text style={[styles.stepTitle, state === 'todo' && styles.stepTodo]}>{title}</Text>
        <Text style={styles.stepSub}>{sub}</Text>
      </View>
    </View>
  );
}

function StepsView({ status, hubIdPage, onDone }: { status: Ready; hubIdPage: string; onDone: () => void }) {
  const unlinked = status.unlinked ?? [];
  const steps = [!!status.phone, !!status.password, !!status.passkey, unlinked.length === 0];
  const done = steps.filter(Boolean).length;
  const left = steps.length - done;
  const passkeyCurrent = !status.passkey;
  return (
    <View style={styles.steps}>
      <View style={styles.stepsHead}>
        <ProgressRing done={done} total={steps.length} />
        <Text accessibilityRole="header" style={styles.stepsTitle}>{left === 1 ? 'Остался один шаг' : `Осталось ${left} шага`}</Text>
      </View>
      <StepRow title="Номер телефона" sub="подтверждён через Telegram" state={status.phone ? 'done' : 'current'} />
      <StepRow title="Пароль HUB ID" sub="один для всех продуктов" state={status.password ? 'done' : 'todo'} />
      <StepRow title="Вход по лицу" sub="один ключ для всех продуктов" state={status.passkey ? 'done' : 'current'} />
      <StepRow
        title="Связать профили"
        sub={unlinked.length ? unlinked.map((p) => p.place).join(', ') : 'клубы и MafBoard по номеру'}
        state={unlinked.length ? (passkeyCurrent ? 'todo' : 'current') : 'done'}
      />
      {unlinked.length && status.linkBotUrl ? (
        <PillButton label="Связать всё" icon="link" onPress={() => void Linking.openURL(status.linkBotUrl ?? '')} />
      ) : null}
      {passkeyCurrent ? <GlassButton label="Создать Passkey" icon="face" onPress={() => void Linking.openURL(hubIdPage)} /> : null}
      <View style={styles.center}><TextLink label="Готово — остальное потом" muted onPress={onDone} /></View>
    </View>
  );
}

function DoneView({ nickname, onClose }: { nickname: string | null; onClose: () => void }) {
  return (
    <View style={styles.doneWrap}>
      <Animated.View entering={ZoomIn.duration(MOTION.enter * 2).easing(MOTION.ease)} style={styles.doneAvatar}>
        <HubAvatar name={nickname} size={96} />
        <Animated.View entering={ZoomIn.delay(220).duration(320)} style={styles.doneBadge}>
          <HubIcon name="check" size={16} color="#6D28D9" />
        </Animated.View>
      </Animated.View>
      <Animated.View entering={FadeInDown.delay(120).duration(MOTION.enter)}>
        <HubTitle text="HUB ID" accent="готов" sub="Теперь вход одинаковый везде: лицо, Telegram или номер с паролем." center />
      </Animated.View>
      <Animated.View entering={FadeIn.delay(240).duration(MOTION.enter)} style={styles.oldLogin}>
        <HubIcon name="shield" size={13} color={HID.muted} />
        <Text style={styles.oldLoginText}>Старый вход тоже работает</Text>
      </Animated.View>
      <PillButton label="Вернуться в My HUB" arrow onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center' },
  fields: { gap: 12 },
  fan: { width: 220, height: 96, alignItems: 'center', justifyContent: 'center' },
  fanItem: { position: 'absolute' },
  fanLogo: { width: 64, height: 64, borderRadius: 16 },
  fanBadge: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(118,69,243,0.3)',
    borderWidth: 1,
    borderColor: 'rgba(196,181,253,0.4)',
  },
  fanCenter: {
    width: 76,
    height: 76,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0E0A18',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    boxShadow: '0 18px 40px -12px rgba(217,70,239,0.7)',
  },
  steps: { gap: 14 },
  stepsHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  stepsTitle: { color: HID.text, fontSize: 21, fontWeight: '800', flex: 1 },
  ring: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 3,
    borderColor: HID.lilac,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 0 18px rgba(196,181,253,0.35)',
  },
  ringText: { color: HID.text, fontSize: 14, fontWeight: '800' },
  stepRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  stepDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepDone: { borderStyle: 'solid', borderColor: HID.lilacSoft, backgroundColor: HID.lilacSoft },
  stepCurrent: { borderStyle: 'solid', borderColor: HID.lilac, backgroundColor: 'rgba(196,181,253,0.35)', boxShadow: '0 0 12px rgba(196,181,253,0.6)' },
  stepTitle: { color: HID.text, fontSize: 15, fontWeight: '700' },
  stepTodo: { color: HID.faint },
  stepSub: { color: HID.muted, fontSize: 12.5, marginTop: 2 },
  doneWrap: { gap: 16, alignItems: 'stretch' },
  doneAvatar: { alignSelf: 'center' },
  doneBadge: {
    position: 'absolute',
    right: -2,
    bottom: 4,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F5F3FF',
  },
  oldLogin: { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  oldLoginText: { color: HID.muted, fontSize: 12.5 },
});
