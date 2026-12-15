// Первый вход на устройстве (доска Pin, шаги 1–5): «Чей это iPad?» (только планшет),
// «Придумайте PIN» → «Повторите PIN» (четвёртая цифра — сразу проверка) → «PIN готов»
// с переключателем Face ID. «Забыли PIN?» ведёт сюда же — «Придумайте новый PIN».
import * as LocalAuthentication from 'expo-local-authentication';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';

import { HubAvatar } from '@/components/hub-id/avatar';
import { PillButton, TextLink } from '@/components/hub-id/buttons';
import { HubIcon, type HubIconName } from '@/components/hub-id/icons';
import { HubScreen, HubTitle } from '@/components/hub-id/layout';
import { PIN_LENGTH, PinDots, PinHint, PinPad, type PinDotsState, type PinKey } from '@/components/hub-id/pin';
import { Text } from '@/components/hub-id/text';
import { HID, MOTION } from '@/components/hub-id/tokens';
import { api, ApiError } from '@/lib/api';
import { isTablet, useDevice, type DeviceMode } from '@/lib/device';
import type { SessionUser } from '@/lib/session';

/** Красные точки держатся секунду, потом снова шаг 1. */
const MISMATCH_MS = 1000;
const DONE_HOLD_MS = 260;

type Step = 'mode' | 'create' | 'repeat' | 'done';

interface DeviceSetupProps {
  token: string;
  user: SessionUser;
  clubName: string;
  /** Нужен ли новый PIN (его нет или «Забыли PIN?»). */
  needsPin: boolean;
  reset?: boolean;
  onFinish: () => void;
  onCancel: () => void;
}

export function DeviceSetup({ token, user, clubName, needsPin, reset, onFinish, onCancel }: DeviceSetupProps) {
  const mode = useDevice((s) => s.mode);
  const askMode = isTablet() && mode === null;
  const [step, setStep] = useState<Step>(askMode ? 'mode' : needsPin ? 'create' : 'done');

  const afterMode = () => setStep(needsPin ? 'create' : 'done');

  const hero = (
    <Animated.View entering={FadeIn.duration(MOTION.enter * 2)} style={styles.hero}>
      <HubAvatar name={user.nickname} size={84} />
      <Text style={styles.heroName}>{user.nickname}</Text>
      <Text style={styles.heroClub}>{clubName}</Text>
    </Animated.View>
  );

  return (
    <HubScreen hero={hero} stepKey={step}>
      {step === 'mode' && <ModeStep onNext={afterMode} />}
      {(step === 'create' || step === 'repeat') && (
        <PinStep token={token} reset={reset} onStep={setStep} onDone={() => setStep('done')} />
      )}
      {step === 'done' && <DoneStep pinCreated={needsPin} onOpen={onFinish} />}
      {step !== 'done' && (
        <View style={styles.center}>
          <TextLink label="Войти другим аккаунтом" muted onPress={onCancel} />
        </View>
      )}
    </HubScreen>
  );
}

function ModeStep({ onNext }: { onNext: () => void }) {
  const [choice, setChoice] = useState<DeviceMode>('work');
  return (
    <View style={styles.body}>
      <HubTitle text="Чей это iPad?" sub="Спросим один раз — сразу после входа HUB ID" center />
      <ModeCard
        icon="user"
        title="Личный"
        text="Только для вас. Касса открывается вашим лицом или PIN."
        active={choice === 'personal'}
        onPress={() => setChoice('personal')}
      />
      <ModeCard
        icon="shield"
        title="Рабочий"
        text="Общий для смены: «Кто за кассой?» и свой PIN у каждого."
        active={choice === 'work'}
        onPress={() => setChoice('work')}
      />
      <PillButton
        label="Дальше"
        arrow
        onPress={() => {
          void useDevice.getState().setMode(choice);
          // На рабочем iPad Face ID открывал бы кассу последнему сотруднику — выключаем.
          if (choice === 'work') void useDevice.getState().setBiometrics(false);
          onNext();
        }}
      />
      <Text style={styles.footnote}>Поменять — в настройках устройства</Text>
    </View>
  );
}

interface ModeCardProps {
  icon: HubIconName;
  title: string;
  text: string;
  active: boolean;
  onPress: () => void;
}

function ModeCard({ icon, title, text, active, onPress }: ModeCardProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      accessibilityLabel={`${title}. ${text}`}
    >
      <Animated.View layout={LinearTransition.duration(MOTION.move)} style={[styles.card, active && styles.cardActive]}>
        <View style={styles.cardIcon}><HubIcon name={icon} size={17} color={HID.lilac} /></View>
        <View style={styles.cardText}>
          <Text style={styles.cardTitle}>{title}</Text>
          <Text style={styles.cardSub}>{text}</Text>
        </View>
        <View style={[styles.radio, active && styles.radioOn]}>{active ? <View style={styles.radioDot} /> : null}</View>
      </Animated.View>
    </Pressable>
  );
}

interface PinStepProps {
  token: string;
  reset?: boolean;
  onStep: (s: Step) => void;
  onDone: () => void;
}

function PinStep({ token, reset, onStep, onDone }: PinStepProps) {
  const [first, setFirst] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [dots, setDots] = useState<PinDotsState>('idle');
  const [shakeKey, setShakeKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fail = (text: string) => {
    setDots('error');
    setShakeKey((k) => k + 1);
    setError(text);
    setTimeout(() => {
      setFirst(null);
      setPin('');
      setDots('idle');
      onStep('create');
    }, MISMATCH_MS);
  };

  const save = async (code: string) => {
    setBusy(true);
    try {
      await api.post('/auth/pin/set', { pin: code }, { token });
      setDots('done');
      setTimeout(onDone, DONE_HOLD_MS);
    } catch (e) {
      fail(e instanceof ApiError ? e.message : 'Не удалось сохранить PIN');
    } finally {
      setBusy(false);
    }
  };

  const onKey = (key: PinKey) => {
    if (busy || dots !== 'idle') return;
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
      setError(null);
      setTimeout(() => { setPin(''); onStep('repeat'); }, 120);
    } else if (first === next) {
      void save(next);
    } else {
      fail('Не совпал — придумайте заново');
    }
  };

  const repeating = !!first;
  return (
    <View style={styles.body}>
      <View style={styles.bars}>
        <View style={[styles.bar, styles.barOn]} />
        <View style={[styles.bar, repeating && styles.barOn]} />
      </View>
      <HubTitle
        text={dots === 'error' ? 'Не совпал' : repeating ? 'Повторите PIN' : reset ? 'Придумайте новый PIN' : 'Придумайте PIN'}
        sub={repeating ? 'Ещё раз те же цифры' : 'Четыре цифры — открывать кассу после блокировки'}
        center
      />
      <PinDots filled={busy ? PIN_LENGTH : pin.length} state={dots} shakeKey={shakeKey} />
      <PinHint text={error} tone="error" />
      <PinPad onKey={onKey} disabled={busy || dots !== 'idle'} canDelete={pin.length > 0} />
    </View>
  );
}

function DoneStep({ pinCreated, onOpen }: { pinCreated: boolean; onOpen: () => void }) {
  const biometricsOn = useDevice((s) => s.biometrics);
  const [hasBiometrics, setHasBiometrics] = useState(false);
  useEffect(() => {
    void (async () => setHasBiometrics((await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync())))()
      .catch(() => setHasBiometrics(false));
  }, []);
  const faceLabel = Platform.OS === 'ios' ? 'Открывать по Face ID' : 'Открывать отпечатком';

  return (
    <View style={styles.body}>
      <PinDots filled={PIN_LENGTH} state="done" />
      <HubTitle
        text={pinCreated ? 'PIN готов' : 'Готово'}
        sub={hasBiometrics ? 'Касса откроется по лицу, а PIN — запасной путь' : 'Касса откроется по вашему PIN'}
        center
      />
      {hasBiometrics ? (
        <View style={styles.toggle}>
          <HubIcon name="face" size={18} color={HID.lilac} />
          <View style={styles.cardText}>
            <Text style={styles.cardTitle}>{faceLabel}</Text>
            <Text style={styles.cardSub}>{isTablet() ? 'на этом iPad' : 'на этом устройстве'}</Text>
          </View>
          <Switch
            value={biometricsOn}
            onValueChange={(on) => void useDevice.getState().setBiometrics(on)}
            trackColor={{ true: HID.violet, false: 'rgba(255,255,255,0.18)' }}
            thumbColor="#FFFFFF"
            accessibilityLabel={faceLabel}
          />
        </View>
      ) : null}
      <PillButton label="Открыть кассу" arrow onPress={onOpen} />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 8 },
  heroName: { color: HID.text, fontSize: 20, fontWeight: '800', marginTop: 6 },
  heroClub: { color: HID.muted, fontSize: 13 },
  body: { gap: 14 },
  center: { alignItems: 'center', paddingTop: 2 },
  footnote: { color: HID.faint, fontSize: 12, textAlign: 'center' },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  cardActive: { borderColor: 'rgba(196,181,253,0.7)', backgroundColor: 'rgba(118,69,243,0.16)', boxShadow: '0 0 24px rgba(118,69,243,0.3)' },
  cardIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  cardText: { flex: 1, gap: 3 },
  cardTitle: { color: HID.text, fontSize: 15, fontWeight: '700' },
  cardSub: { color: HID.muted, fontSize: 12.5, lineHeight: 17 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.35)', alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: HID.lilac },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: HID.lilac },
  bars: { flexDirection: 'row', gap: 6 },
  bar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.14)' },
  barOn: { experimental_backgroundImage: 'linear-gradient(90deg, #A78BFA 0%, #F0ABFC 100%)' },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
});
