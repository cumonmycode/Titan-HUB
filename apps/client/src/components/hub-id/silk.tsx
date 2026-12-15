// Живой шёлк — фон всех экранов HUB ID. Волны — огромные эллипсы с градиентом,
// чей верхний край пересекает экран дугой; каждая медленно дрейфует в своём ритме
// (16–26 с, как на сайте). При «Уменьшении движения» волны стоят.
import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { GRADIENT, HID, MOTION } from './tokens';

interface Wave {
  /** Где верх волны пересекает экран — доля высоты. */
  top: number;
  fill: string;
  opacity: number;
  duration: number;
  /** Задержка старта — чтобы волны не двигались в такт. */
  delay: number;
  tilt: number;
  edge?: boolean;
}

const WAVES: readonly Wave[] = [
  { top: 0.12, fill: GRADIENT.silkViolet, opacity: 0.35, duration: 26000, delay: 0, tilt: 8 },
  { top: 0.44, fill: GRADIENT.silkViolet, opacity: 1, duration: 16000, delay: 0, tilt: -9, edge: true },
  { top: 0.55, fill: '#0A0514', opacity: 0.72, duration: 21000, delay: 1200, tilt: -5 },
  { top: 0.62, fill: GRADIENT.silkMagenta, opacity: 0.92, duration: 18000, delay: 600, tilt: -11, edge: true },
  { top: 0.76, fill: '#06030C', opacity: 0.78, duration: 26000, delay: 1800, tilt: -6 },
  { top: 0.84, fill: GRADIENT.silkViolet, opacity: 0.5, duration: 21000, delay: 900, tilt: -4 },
];

/** Эллипс сжат по высоте: верх — пологая дуга, края уходят за экран. */
const SQUASH = 0.34;

interface SilkWaveProps {
  wave: Wave;
  width: number;
  height: number;
  still: boolean;
}

function SilkWave({ wave, width, height, still }: SilkWaveProps) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    t.value = withDelay(wave.delay, withRepeat(withTiming(1, { duration: wave.duration, easing: MOTION.inOut }), -1, true));
  }, [still, t, wave.delay, wave.duration]);

  const tilt = wave.tilt;
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(t.value, [0, 1], [0, -70]) },
      { translateY: interpolate(t.value, [0, 1], [0, 26]) },
      { rotate: `${tilt + interpolate(t.value, [0, 1], [0, 3])}deg` },
      { scaleY: SQUASH * interpolate(t.value, [0, 1], [1, 1.1]) },
    ],
  }));

  const size = width * 2.6;
  const base: ViewStyle = {
    position: 'absolute',
    width: size,
    height: size,
    borderRadius: size / 2,
    left: (width - size) / 2,
    // Верх сжатого эллипса оказывается на нужной высоте экрана.
    top: height * wave.top - (size * (1 - SQUASH)) / 2,
    opacity: wave.opacity,
    ...(wave.fill.startsWith('#') ? { backgroundColor: wave.fill } : { experimental_backgroundImage: wave.fill }),
    ...(wave.edge ? { borderWidth: 2, borderColor: 'rgba(240,171,252,0.55)' } : null),
  };
  return <Animated.View pointerEvents="none" style={[base, style]} />;
}

/** Фон на весь экран. Кладётся первым ребёнком корневого View. */
export function Silk() {
  const { width, height } = useWindowDimensions();
  const still = useReducedMotion();
  return (
    <View pointerEvents="none" style={styles.root}>
      <View style={styles.glow} />
      {WAVES.map((w) => <SilkWave key={`${w.top}`} wave={w} width={width} height={height} still={still} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, backgroundColor: HID.bg, overflow: 'hidden' },
  glow: { ...StyleSheet.absoluteFill, experimental_backgroundImage: GRADIENT.glow },
});
