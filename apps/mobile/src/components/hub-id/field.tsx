// Поле HUB ID: подпись, стеклянная плашка, иконка. В фокусе рамка мягко
// загорается сиреневым; ошибка — тряска 420 мс и вибрация (доска Buttons).
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type TextInputProps } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { HubIcon, type HubIconName } from './icons';
import { Text, TextInput } from './text';
import { HID, MOTION } from './tokens';

/** Тряска по сигналу: увеличьте `key`, и блок дрогнет. */
export function useShake(key: number) {
  const x = useSharedValue(0);
  useEffect(() => {
    if (key === 0) return;
    const step = MOTION.shake / 6;
    x.value = withSequence(
      withTiming(-9, { duration: step }), withTiming(9, { duration: step }), withTiming(-7, { duration: step }),
      withTiming(7, { duration: step }), withTiming(-3, { duration: step }), withTiming(0, { duration: step }),
    );
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  }, [key, x]);
  return useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
}

interface HubFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  icon: HubIconName;
  /** Неизменяемая приставка перед значением, например «+7». */
  prefix?: string;
  invalid?: boolean;
}

export function HubField({ label, icon, prefix, invalid, onFocus, onBlur, ...input }: HubFieldProps) {
  const [focused, setFocused] = useState(false);
  const glow = useSharedValue(0);
  useEffect(() => {
    glow.value = withTiming(focused ? 1 : 0, { duration: MOTION.move });
  }, [focused, glow]);
  const boxStyle = useAnimatedStyle(() => ({
    borderColor: invalid
      ? 'rgba(252,165,165,0.7)'
      : interpolateColor(glow.value, [0, 1], ['rgba(255,255,255,0.11)', 'rgba(232,121,249,0.75)']),
    backgroundColor: interpolateColor(glow.value, [0, 1], ['rgba(255,255,255,0.05)', 'rgba(196,181,253,0.09)']),
  }));

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <Animated.View style={[styles.box, focused && styles.boxFocused, boxStyle]}>
        <HubIcon name={icon} size={17} color={focused ? HID.lilac : HID.muted} />
        {prefix ? <Text style={styles.prefix}>{prefix}</Text> : null}
        <TextInput
          {...input}
          accessibilityLabel={input.accessibilityLabel ?? label}
          onFocus={(e) => { setFocused(true); onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); onBlur?.(e); }}
          placeholderTextColor={HID.faint}
          selectionColor={HID.pink}
          cursorColor={HID.pink}
          keyboardAppearance="dark"
          style={styles.input}
        />
      </Animated.View>
    </View>
  );
}

/** Строка ошибки: появляется и исчезает плавно, читается VoiceOver. */
export function ErrorLine({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <Animated.Text
      key={text}
      entering={FadeIn.duration(MOTION.enter)}
      exiting={FadeOut.duration(MOTION.move)}
      accessibilityLiveRegion="polite"
      style={styles.error}
    >
      {text}
    </Animated.Text>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 7 },
  label: { color: HID.label, fontSize: 12, fontWeight: '600' },
  box: {
    height: 50,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingLeft: 13,
    paddingRight: 8,
  },
  boxFocused: { boxShadow: '0 0 0 4px rgba(217,70,239,0.14)' },
  prefix: { color: HID.text, fontSize: 16, fontWeight: '600' },
  input: { flex: 1, color: HID.text, fontSize: 16, fontWeight: '500', paddingVertical: 10, fontVariant: ['tabular-nums'] },
  error: { color: HID.red, fontSize: 13, textAlign: 'center', lineHeight: 18 },
});
