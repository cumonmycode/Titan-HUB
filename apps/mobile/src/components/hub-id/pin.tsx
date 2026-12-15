// PIN кассы в стиле HUB ID (доска Pin): точки «выпрыгивают» при каждой цифре, при ошибке
// краснеют и трясутся (420 мс), при успехе сливаются в кольцо с галочкой. Клавиши —
// стеклянные круги, при нажатии вдавливаются и вспыхивают сиреневым кольцом.
import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';

import { useShake } from './field';
import { HubIcon } from './icons';
import { Text } from './text';
import { HID, MOTION } from './tokens';

export const PIN_LENGTH = 4;

export type PinKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'delete';
const ROWS: (PinKey | null)[][] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  [null, '0', 'delete'],
];

export type PinDotsState = 'idle' | 'error' | 'done';

interface PinDotsProps {
  filled: number;
  state?: PinDotsState;
  /** Меняется при каждой ошибке — точки трясутся. */
  shakeKey?: number;
  length?: number;
}

export function PinDots({ filled, state = 'idle', shakeKey = 0, length = PIN_LENGTH }: PinDotsProps) {
  const shake = useShake(shakeKey);
  if (state === 'done') {
    return (
      <Animated.View entering={ZoomIn.duration(MOTION.enter).easing(MOTION.ease)} style={styles.doneRing} accessibilityLabel="PIN принят">
        <HubIcon name="check" size={18} color={HID.ink} />
      </Animated.View>
    );
  }
  return (
    <Animated.View style={[styles.dots, shake]} accessibilityLabel={`Введено цифр: ${filled} из ${length}`}>
      {Array.from({ length }, (_, i) => (
        <Dot key={i} active={i < filled} error={state === 'error'} />
      ))}
    </Animated.View>
  );
}

function Dot({ active, error }: { active: boolean; error: boolean }) {
  const pop = useSharedValue(1);
  const still = useReducedMotion();
  useEffect(() => {
    if (active && !still) pop.set(withSequence(withTiming(1.35, { duration: 80 }), withTiming(1, { duration: 140, easing: MOTION.ease })));
  }, [active, still, pop]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  return <Animated.View style={[styles.dot, active && styles.dotOn, error && styles.dotError, style]} />;
}

interface PinPadProps {
  onKey: (key: PinKey) => void;
  disabled?: boolean;
  canDelete?: boolean;
  /** Диаметр клавиши: 64 на телефоне, крупнее на iPad. */
  size?: number;
}

export function PinPad({ onKey, disabled, canDelete = true, size = 64 }: PinPadProps) {
  return (
    <View style={[styles.pad, { gap: size * 0.22 }]}>
      {ROWS.map((row, r) => (
        <View key={r} style={[styles.row, { gap: size * 0.36 }]}>
          {row.map((key, c) =>
            key === null ? (
              <View key={c} style={{ width: size, height: size }} />
            ) : (
              <PadKey key={key} value={key} size={size} disabled={disabled || (key === 'delete' && !canDelete)} onPress={onKey} />
            ),
          )}
        </View>
      ))}
    </View>
  );
}

function PadKey({ value, size, disabled, onPress }: { value: PinKey; size: number; disabled?: boolean; onPress: (k: PinKey) => void }) {
  const pressed = useSharedValue(0);
  const keyStyle = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(pressed.value, [0, 1], [1, 0.94]) }] }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: pressed.value }));
  const isDelete = value === 'delete';
  return (
    <Pressable
      onPress={() => {
        if (disabled) return;
        void Haptics.selectionAsync().catch(() => {});
        onPress(value);
      }}
      onPressIn={() => pressed.set(withTiming(1, { duration: MOTION.press }))}
      onPressOut={() => pressed.set(withTiming(0, { duration: MOTION.press * 2 }))}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={isDelete ? 'Стереть' : value}
      hitSlop={6}
    >
      <Animated.View
        style={[
          isDelete ? styles.deleteKey : styles.key,
          { width: size, height: size, borderRadius: size / 2 },
          disabled && isDelete && styles.faded,
          keyStyle,
        ]}
      >
        {isDelete ? null : <Animated.View pointerEvents="none" style={[styles.ring, { borderRadius: size / 2 }, ringStyle]} />}
        {isDelete ? <HubIcon name="delete" size={size * 0.34} color={HID.muted} /> : <Text style={[styles.digit, { fontSize: size * 0.42 }]}>{value}</Text>}
      </Animated.View>
    </Pressable>
  );
}

/** Подсказка под точками: «Осталось 3 попытки», пауза с обратным отсчётом. */
export function PinHint({ text, tone = 'muted' }: { text: string | null; tone?: 'muted' | 'error' }) {
  if (!text) return <View style={styles.hintSpace} />;
  return (
    <Animated.View key={text} entering={FadeIn.duration(MOTION.enter)} style={styles.hintSpace}>
      <Text style={[styles.hint, tone === 'error' && styles.hintError]}>{text}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', gap: 18, height: 30, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 13, height: 13, borderRadius: 7, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.32)' },
  dotOn: { backgroundColor: HID.lilac, borderColor: HID.lilac, boxShadow: '0 0 12px rgba(196,181,253,0.75)' },
  dotError: { backgroundColor: '#F87171', borderColor: '#F87171', boxShadow: '0 0 12px rgba(248,113,113,0.7)' },
  doneRing: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    experimental_backgroundImage: 'linear-gradient(135deg, #E9D5FF 0%, #C4B5FD 100%)',
    boxShadow: '0 0 18px rgba(196,181,253,0.8)',
  },
  pad: { alignItems: 'center' },
  row: { flexDirection: 'row' },
  key: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  deleteKey: { alignItems: 'center', justifyContent: 'center' },
  ring: {
    ...StyleSheet.absoluteFill,
    borderWidth: 2,
    borderColor: HID.pinkLight,
    backgroundColor: 'rgba(118,69,243,0.45)',
    boxShadow: '0 0 22px rgba(217,70,239,0.55)',
  },
  digit: { color: HID.text, fontWeight: '500', fontVariant: ['tabular-nums'] },
  faded: { opacity: 0.35 },
  hintSpace: { minHeight: 20, alignItems: 'center', justifyContent: 'center' },
  hint: { color: HID.muted, fontSize: 13, textAlign: 'center' },
  hintError: { color: HID.red },
});
