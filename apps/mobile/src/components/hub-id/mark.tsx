// Знак HUB ID: планета с вращающимся просветом и наклонное кольцо (доска Main).
// Рисуется обычными View, чтобы одинаково работать в обоих приложениях.
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { HID } from './tokens';

interface HubMarkProps {
  size?: number;
  ring?: string;
  planet?: string;
  animated?: boolean;
}

export function HubMark({ size = 34, ring = HID.magenta, planet = '#FFFFFF', animated = true }: HubMarkProps) {
  const still = useReducedMotion() || !animated;
  const spin = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    spin.value = withRepeat(withTiming(1, { duration: 9000, easing: Easing.linear }), -1, false);
  }, [still, spin]);
  const planetStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360}deg` }] }));

  const p = size * 0.5;
  const r = size * 0.9;
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View
        style={[
          styles.abs,
          {
            left: (size - p) / 2,
            top: (size - p) / 2,
            width: p,
            height: p,
            borderRadius: p / 2,
            borderWidth: size * 0.075,
            borderColor: planet,
            borderTopColor: 'transparent',
          },
          planetStyle,
        ]}
      />
      <View
        style={[
          styles.abs,
          {
            left: (size - r) / 2,
            top: (size - r) / 2,
            width: r,
            height: r,
            borderRadius: r / 2,
            borderWidth: size * 0.085,
            borderColor: ring,
            boxShadow: `0 0 ${Math.round(size * 0.25)}px ${ring}`,
            transform: [{ rotate: '-30deg' }, { scaleY: 0.315 }],
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
});
