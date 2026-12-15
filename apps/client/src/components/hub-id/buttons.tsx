// Кнопки HUB ID (доска Buttons): сиреневая «таблетка» с бегущим бликом, пара
// стеклянных кнопок и голубая кнопка Telegram. Нажатие — вдавливание до 0.97 за 120 мс;
// у Telegram при нажатии вспыхивает голубая рамка и улетает самолётик.
import * as Haptics from 'expo-haptics';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { HubIcon, type HubIconName } from './icons';
import { Text } from './text';
import { GRADIENT, HID, MOTION } from './tokens';

const tap = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

/** Вдавливание при нажатии — общее для всех кнопок набора. */
function usePress() {
  const pressed = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(pressed.value, [0, 1], [1, 0.97]) }] }));
  return {
    style,
    onPressIn: () => pressed.set(withTiming(1, { duration: MOTION.press })),
    onPressOut: () => pressed.set(withTiming(0, { duration: MOTION.press * 1.5 })),
  };
}

interface PillButtonProps {
  label: string;
  onPress: () => void;
  icon?: HubIconName;
  arrow?: boolean;
  loading?: boolean;
  disabled?: boolean;
  height?: number;
}

/** Основная кнопка: сиреневая таблетка, блик пробегает раз в 4 секунды. */
export function PillButton({ label, onPress, icon, arrow, loading, disabled, height = 50 }: PillButtonProps) {
  const press = usePress();
  const still = useReducedMotion();
  const [width, setWidth] = useState(0);
  const sheen = useSharedValue(0);
  const idle = !disabled && !loading && !still;
  useEffect(() => {
    sheen.value = idle ? withRepeat(withTiming(1, { duration: 4000, easing: MOTION.inOut }), -1, false) : 0;
  }, [idle, sheen]);
  const sheenStyle = useAnimatedStyle(() => ({
    opacity: idle ? 1 : 0,
    transform: [
      { translateX: interpolate(sheen.value, [0, 0.55, 1], [-width * 0.5, -width * 0.5, width * 1.2]) },
      { skewX: '-20deg' },
    ],
  }));

  return (
    <Animated.View style={[press.style, disabled && styles.disabled]}>
      <Pressable
        onPress={() => { if (disabled || loading) return; tap(); onPress(); }}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        disabled={disabled || loading}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: !!disabled, busy: !!loading }}
        style={[styles.pill, { height }]}
      >
        <Animated.View pointerEvents="none" style={[styles.sheen, { width: width * 0.36 }, sheenStyle]} />
        {loading ? (
          <ActivityIndicator color={HID.ink} />
        ) : (
          <>
            {icon ? <HubIcon name={icon} size={19} color={HID.ink} /> : null}
            <Text style={styles.pillText}>{label}</Text>
            {arrow ? <Text style={styles.pillText}>→</Text> : null}
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}

interface GlassButtonProps {
  label: string;
  onPress: () => void;
  icon?: HubIconName;
  /** Голубой акцент Telegram: иконка и вспышка при нажатии. */
  telegram?: boolean;
  loading?: boolean;
  disabled?: boolean;
  height?: number;
  /** Растянуть в ряду пары кнопок. */
  flex?: boolean;
}

/** Стеклянная кнопка. У Telegram при нажатии самолётик улетает вверх по дуге (600 мс). */
export function GlassButton({ label, onPress, icon, telegram, loading, disabled, height = 46, flex }: GlassButtonProps) {
  const press = usePress();
  const still = useReducedMotion();
  const flight = useSharedValue(0);
  const flash = useSharedValue(0);
  const tone = telegram ? HID.tg : HID.lilacSoft;

  const run = () => {
    if (disabled || loading) return;
    tap();
    if (telegram && !still) {
      flight.value = 0;
      flight.value = withTiming(1, { duration: 600, easing: MOTION.ease });
      flash.value = withSequence(withTiming(1, { duration: 90 }), withTiming(0, { duration: 520 }));
    }
    onPress();
  };

  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));
  const planeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(flight.value, [0, 0.12, 0.85, 1], [0, 1, 1, 0]),
    transform: [
      { translateX: interpolate(flight.value, [0, 1], [0, 90]) },
      { translateY: interpolate(flight.value, [0, 0.5, 1], [0, -40, -150]) },
      { rotate: `${interpolate(flight.value, [0, 1], [0, -18])}deg` },
    ],
  }));

  return (
    <Animated.View style={[press.style, flex && styles.flex, disabled && styles.disabled]}>
      <Pressable
        onPress={run}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        disabled={disabled || loading}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: !!disabled, busy: !!loading }}
        style={[styles.glass, { height }]}
      >
        <Animated.View pointerEvents="none" style={[styles.flash, flashStyle]} />
        {loading ? (
          <ActivityIndicator color={tone} />
        ) : (
          <>
            {icon ? <HubIcon name={icon} size={17} color={tone} /> : null}
            <Text style={styles.glassText}>{label}</Text>
          </>
        )}
      </Pressable>
      {telegram ? (
        <Animated.View pointerEvents="none" style={[styles.plane, planeStyle]}>
          <HubIcon name="tg" size={22} color={HID.tg} />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

interface TelegramButtonProps {
  label: string;
  onPress: () => void;
  loading?: boolean;
  height?: number;
}

/** Залитая голубая кнопка «Открыть Telegram». */
export function TelegramButton({ label, onPress, loading, height = 48 }: TelegramButtonProps) {
  const press = usePress();
  return (
    <Animated.View style={press.style}>
      <Pressable
        onPress={() => { if (loading) return; tap(); onPress(); }}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[styles.tg, { height }]}
      >
        {loading ? <ActivityIndicator color="#fff" /> : (
          <>
            <HubIcon name="tg" size={18} color="#FFFFFF" />
            <Text style={styles.tgText}>{label}</Text>
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}

/** Две кнопки в ряд. */
export function ButtonPair({ children }: { children: ReactNode }) {
  return <View style={styles.pair}>{children}</View>;
}

interface TextLinkProps {
  label: string;
  onPress: () => void;
  muted?: boolean;
}

export function TextLink({ label, onPress, muted }: TextLinkProps) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button">
      {({ pressed }) => <Text style={[styles.link, muted && styles.linkMuted, pressed && styles.linkPressed]}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  disabled: { opacity: 0.45 },
  pill: {
    borderRadius: 14,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    experimental_backgroundImage: GRADIENT.primary,
    boxShadow: '0 14px 34px -10px rgba(192,132,252,0.75), inset 0 1px 0 #FFFFFF',
  },
  pillText: { color: HID.ink, fontSize: 15, fontWeight: '700' },
  sheen: {
    position: 'absolute',
    top: -10,
    bottom: -10,
    left: 0,
    experimental_backgroundImage: 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.7) 50%, rgba(255,255,255,0) 100%)',
  },
  glass: {
    borderRadius: 12,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.13)',
  },
  glassText: { color: HID.text, fontSize: 14, fontWeight: '600' },
  flash: {
    ...StyleSheet.absoluteFill,
    borderRadius: 12,
    backgroundColor: 'rgba(56,189,248,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(125,211,252,0.75)',
    boxShadow: '0 0 26px rgba(56,189,248,0.45)',
  },
  plane: { position: 'absolute', left: '50%', top: 12, marginLeft: 20 },
  tg: {
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    experimental_backgroundImage: GRADIENT.telegram,
    boxShadow: '0 12px 30px -12px rgba(42,171,238,0.9), inset 0 1px 0 rgba(255,255,255,0.45)',
  },
  tgText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  pair: { flexDirection: 'row', gap: 10 },
  link: { color: HID.lilac, fontSize: 13.5, fontWeight: '600', textAlign: 'center' },
  linkMuted: { color: HID.muted, fontWeight: '500' },
  linkPressed: { opacity: 0.55 },
});
