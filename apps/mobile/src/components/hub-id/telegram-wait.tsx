// Вход через Telegram, шаги 4–5 доски Telegram: ожидание ответа бота и успех.
// Ожидание: голубой шар с двумя расходящимися кольцами-пульсами, таймер тает за
// 5 минут, шаги «Бот открыт → Ждём «Да, это я» → Вход» загораются по очереди.
// «Время вышло» — шар гаснет, кнопка «Новый код». «Нет» — короткая красная вспышка.
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  ZoomIn,
  type SharedValue,
} from 'react-native-reanimated';

import { PillButton, TelegramButton, TextLink } from './buttons';
import { HubIcon } from './icons';
import { Text } from './text';
import { GRADIENT, HID, MOTION, TICKET_MS } from './tokens';

export type TelegramPhase = 'waiting' | 'expired' | 'rejected';

interface TelegramWaitProps {
  phase: TelegramPhase;
  /** Бот уже открыт — первый шаг отмечен. */
  opened: boolean;
  /** Когда билет сгорает (мс). */
  expiresAt: number;
  /** Сколько живёт билет: от этого считается полоса таймера. */
  totalMs?: number;
  /** Заголовок ожидания; к нему дописывается таймер. По умолчанию «Ждём ответ». */
  title?: string;
  /** Подсказка под заголовком во время ожидания. */
  hint?: string;
  /** Причина отказа от бота, если есть. */
  note?: string | null;
  onOpen: () => void;
  onRetry: () => void;
  onCancel: () => void;
  cancelLabel?: string;
}

function useCountdown(expiresAt: number, active: boolean): number {
  const [left, setLeft] = useState(() => Math.max(0, expiresAt - Date.now()));
  useEffect(() => {
    if (!active) return;
    const update = () => setLeft(Math.max(0, expiresAt - Date.now()));
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [expiresAt, active]);
  return left;
}

const mmss = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function TelegramWait(props: TelegramWaitProps) {
  const { phase, opened, expiresAt, totalMs = TICKET_MS, title = 'Ждём ответ', hint, note, onOpen, onRetry, onCancel, cancelLabel = 'Отмена' } = props;
  const waiting = phase === 'waiting';
  const left = useCountdown(expiresAt, waiting);
  const flash = useSharedValue(0);

  useEffect(() => {
    if (phase === 'rejected') {
      flash.value = withSequence(withTiming(1, { duration: 90 }), withTiming(0, { duration: 420 }));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } else if (phase === 'expired') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    }
  }, [phase, flash]);
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));

  const heading = phase === 'expired' ? 'Время вышло' : phase === 'rejected' ? 'Вход отменён' : `${title} · ${mmss(left)}`;
  const text = phase === 'expired'
    ? 'Старый билет больше не действует — создадим новый.'
    : phase === 'rejected'
      ? (note || 'В Telegram нажали «Нет». Если это были не вы — смените пароль.')
      : (hint ?? 'Нажмите «Да, это я» у бота и вернитесь в приложение.');

  return (
    <View style={styles.wrap}>
      <Animated.View pointerEvents="none" style={[styles.redFlash, flashStyle]} />
      <TelegramOrb active={waiting} />
      <View style={styles.texts}>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.heading}>{heading}</Text>
        <Text style={styles.text}>{text}</Text>
      </View>
      {waiting ? <TimerBar expiresAt={expiresAt} totalMs={totalMs} /> : null}
      {waiting ? <Steps opened={opened} /> : null}
      {waiting
        ? <TelegramButton label="Открыть Telegram" onPress={onOpen} />
        : <PillButton label={phase === 'expired' ? 'Новый код' : 'Попробовать снова'} icon="refresh" onPress={onRetry} />}
      <TextLink label={cancelLabel} onPress={onCancel} muted />
    </View>
  );
}

function ringStyle(v: SharedValue<number>, active: boolean) {
  'worklet';
  return {
    opacity: active ? interpolate(v.value, [0, 1], [0.7, 0]) : 0,
    transform: [{ scale: interpolate(v.value, [0, 1], [0.7, 1.75]) }],
  };
}

/** Голубой шар с самолётиком; пока ждём — два кольца расходятся пульсом, шар дышит. */
function TelegramOrb({ active }: { active: boolean }) {
  const still = useReducedMotion();
  const p1 = useSharedValue(0);
  const p2 = useSharedValue(0);
  const breathe = useSharedValue(0);
  const dim = useSharedValue(active ? 1 : 0.35);
  const moving = active && !still;
  useEffect(() => {
    dim.value = withTiming(active ? 1 : 0.35, { duration: MOTION.enter * 2 });
    if (!moving) {
      p1.value = 0;
      p2.value = 0;
      breathe.value = withTiming(0, { duration: MOTION.move });
      return;
    }
    const pulse = () => withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1, false);
    p1.value = pulse();
    p2.value = withDelay(600, pulse());
    breathe.value = withRepeat(withTiming(1, { duration: 1200, easing: MOTION.inOut }), -1, true);
  }, [active, moving, p1, p2, breathe, dim]);

  const r1 = useAnimatedStyle(() => ringStyle(p1, moving));
  const r2 = useAnimatedStyle(() => ringStyle(p2, moving));
  const core = useAnimatedStyle(() => ({
    opacity: dim.value,
    transform: [{ scale: 1 + breathe.value * 0.04 }],
    boxShadow: `0 0 ${Math.round(24 + breathe.value * 22)}px rgba(56,189,248,${0.35 + 0.3 * dim.value})`,
  }));

  return (
    <View style={styles.orb} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.pulse, styles.pulseBlue, r1]} />
      <Animated.View style={[styles.pulse, styles.pulseViolet, r2]} />
      <Animated.View style={[styles.core, core]}>
        <HubIcon name="tg" size={32} color="#FFFFFF" />
      </Animated.View>
    </View>
  );
}

/** Тающая полоса таймера: от оставшегося времени к нулю, линейно. */
function TimerBar({ expiresAt, totalMs }: { expiresAt: number; totalMs: number }) {
  const v = useSharedValue(1);
  useEffect(() => {
    const left = Math.max(0, expiresAt - Date.now());
    v.value = Math.min(1, left / totalMs);
    v.value = withTiming(0, { duration: left, easing: Easing.linear });
  }, [expiresAt, totalMs, v]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: v.value }] }));
  return (
    <View style={styles.track}>
      <Animated.View style={[styles.fill, style]} />
    </View>
  );
}

function Steps({ opened }: { opened: boolean }) {
  return (
    <View style={styles.steps}>
      <Step n={1} label="Бот открыт" state={opened ? 'done' : 'now'} />
      <Step n={2} label="Ждём «Да, это я»" state={opened ? 'now' : 'todo'} dots={opened} />
      <Step n={3} label="Вход" state="todo" />
    </View>
  );
}

type StepState = 'done' | 'now' | 'todo';

function Step({ n, label, state, dots }: { n: number; label: string; state: StepState; dots?: boolean }) {
  const still = useReducedMotion();
  const glow = useSharedValue(0);
  useEffect(() => {
    glow.value = state === 'now' && !still ? withRepeat(withTiming(1, { duration: 1200, easing: MOTION.inOut }), -1, true) : 0;
  }, [state, still, glow]);
  const glowStyle = useAnimatedStyle(() => ({ opacity: state === 'now' ? 0.55 + 0.45 * glow.value : 1 }));
  const a11y = state === 'done' ? ', готово' : state === 'now' ? ', сейчас' : '';

  return (
    <View style={styles.step} accessible accessibilityLabel={`${label}${a11y}`}>
      {state === 'done' ? (
        <Animated.View key="done" entering={ZoomIn.duration(MOTION.enter).easing(MOTION.ease)} style={[styles.dot, styles.dotDone]}>
          <HubIcon name="check" size={12} color="#5B21B6" />
        </Animated.View>
      ) : (
        <Animated.View key={state} style={[styles.dot, state === 'now' ? styles.dotNow : styles.dotTodo, glowStyle]}>
          <Text style={styles.dotText}>{n}</Text>
        </Animated.View>
      )}
      <Text style={[styles.stepText, state === 'todo' && styles.stepTodo]}>{label}</Text>
      {dots ? <Dots /> : null}
    </View>
  );
}

/** Три точки «печатает…». */
function Dots() {
  return (
    <View style={styles.dots}>
      <Dot delay={0} />
      <Dot delay={200} />
      <Dot delay={400} />
    </View>
  );
}

function Dot({ delay }: { delay: number }) {
  const v = useSharedValue(0.25);
  useEffect(() => {
    v.value = withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 480 }), withTiming(0.25, { duration: 720 })), -1, false));
  }, [delay, v]);
  const style = useAnimatedStyle(() => ({ opacity: v.value }));
  return <Animated.View style={[styles.dotSmall, style]} />;
}

interface HubSuccessProps {
  /** Имя для «Привет, …!»; без него — «Готово». */
  name?: string | null;
  product: string;
  /** Полоса дошла до конца — пора входить. */
  onDone: () => void;
}

/** Успех: кольцо с аватаром появляется, галочка «рисуется» слева направо, полоса — переход в продукт. */
export function HubSuccess({ name, product, onDone }: HubSuccessProps) {
  const bar = useSharedValue(0);
  const tick = useSharedValue(0);
  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    tick.value = withDelay(260, withTiming(1, { duration: 420, easing: MOTION.ease }));
    bar.value = withTiming(1, { duration: 1100, easing: MOTION.inOut });
    const id = setTimeout(onDone, 1200);
    return () => clearTimeout(id);
    // onDone вызывается один раз за показ экрана.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const barStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: bar.value }] }));
  const tickStyle = useAnimatedStyle(() => ({ width: 18 * tick.value }));
  const letter = (name ?? '').trim().charAt(0).toUpperCase() || 'H';

  return (
    <View style={styles.wrap}>
      <Animated.View entering={ZoomIn.duration(MOTION.enter * 2).easing(MOTION.ease)} style={styles.avatarRing}>
        <View style={styles.avatar}><Text style={styles.avatarText}>{letter}</Text></View>
        <Animated.View entering={ZoomIn.delay(200).duration(320).easing(MOTION.ease)} style={styles.badge}>
          <Animated.View style={[styles.tickClip, tickStyle]}>
            <HubIcon name="check" size={18} color="#6D28D9" />
          </Animated.View>
        </Animated.View>
      </Animated.View>
      <Animated.View entering={FadeIn.delay(150).duration(MOTION.enter)} style={styles.texts}>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.hello}>
          {name ? 'Привет, ' : 'Готово'}
          {name ? <Text style={styles.accent}>{`${name}!`}</Text> : null}
        </Text>
        <Text style={styles.text}>{`Входим в ${product}…`}</Text>
      </Animated.View>
      <View style={styles.track}><Animated.View style={[styles.fill, styles.fillLilac, barStyle]} /></View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14, paddingTop: 4 },
  redFlash: { ...StyleSheet.absoluteFill, margin: -20, backgroundColor: 'rgba(239,68,68,0.28)' },
  orb: { alignSelf: 'center', width: 150, height: 150, alignItems: 'center', justifyContent: 'center' },
  pulse: { position: 'absolute', width: 90, height: 90, borderRadius: 45, borderWidth: 2 },
  pulseBlue: { borderColor: '#38BDF8' },
  pulseViolet: { borderColor: '#A78BFA' },
  core: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    experimental_backgroundImage: GRADIENT.telegram,
  },
  texts: { alignItems: 'center', gap: 6 },
  heading: { color: HID.text, fontSize: 18, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'] },
  text: { color: HID.muted, fontSize: 13.5, lineHeight: 19, textAlign: 'center' },
  track: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  fill: { flex: 1, transformOrigin: 'left', backgroundColor: HID.tg },
  fillLilac: { experimental_backgroundImage: GRADIENT.bar },
  steps: { gap: 10, padding: 14, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.045)' },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: '#F5EBFF' },
  dotNow: { backgroundColor: HID.tgDeep, boxShadow: '0 0 0 5px rgba(42,171,238,0.22)' },
  dotTodo: { backgroundColor: 'rgba(255,255,255,0.08)' },
  dotText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  stepText: { flex: 1, color: HID.text, fontSize: 13.5 },
  stepTodo: { color: HID.faint },
  dots: { flexDirection: 'row', gap: 3 },
  dotSmall: { width: 4, height: 4, borderRadius: 2, backgroundColor: HID.tg },
  avatarRing: {
    alignSelf: 'center',
    width: 110,
    height: 110,
    borderRadius: 55,
    padding: 4,
    experimental_backgroundImage: GRADIENT.ring,
    boxShadow: '0 0 40px rgba(217,70,239,0.45)',
  },
  avatar: { flex: 1, borderRadius: 51, backgroundColor: HID.avatar, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontSize: 36, fontWeight: '800' },
  badge: {
    position: 'absolute',
    right: -2,
    bottom: 2,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F5EBFF',
    boxShadow: '0 0 0 4px #160F26',
  },
  tickClip: { position: 'absolute', left: 8, top: 8, height: 18, overflow: 'hidden' },
  hello: { color: HID.text, fontSize: 24, fontWeight: '800', textAlign: 'center' },
  accent: { color: HID.pink },
});
