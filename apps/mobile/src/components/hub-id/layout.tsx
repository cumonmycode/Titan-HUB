// Каркас экранов HUB ID (доска Apps): живой шёлк на весь экран, сверху знак
// продукта, снизу стеклянная шторка. Шторка выезжает снизу, её содержимое
// при смене шага плавно перетекает: высота меняется за 180 мс, новый шаг проявляется.
import { BlurView } from 'expo-blur';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Silk } from './silk';
import { Text } from './text';
import { GRADIENT, HID, MOTION } from './tokens';

const IS_IOS = Platform.OS === 'ios';
/** Шторка не шире телефона — на iPad она стоит по центру. */
const SHEET_MAX = 460;

interface HubScreenProps {
  /** Верх экрана: знак продукта и заголовок. */
  hero: ReactNode;
  /** Содержимое шторки. */
  children: ReactNode;
  /** Меняется вместе с шагом — содержимое шторки проявляется заново. */
  stepKey: string;
  /** Над шторкой, слева сверху — например, «Назад». */
  corner?: ReactNode;
}

export function HubScreen({ hero, children, stepKey, corner }: HubScreenProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <Silk />
      <KeyboardAvoidingView style={styles.flex} behavior={IS_IOS ? 'padding' : undefined}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 12 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          {corner ? <View style={[styles.corner, { top: insets.top + 6 }]}>{corner}</View> : null}
          <Animated.View entering={FadeInDown.duration(MOTION.enter * 2).easing(MOTION.ease)} style={styles.hero}>
            {hero}
          </Animated.View>
          <Animated.View
            entering={FadeInDown.duration(MOTION.enter * 2).delay(80).easing(MOTION.ease)}
            layout={LinearTransition.duration(MOTION.move)}
            style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 10 }]}
          >
            {IS_IOS ? <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} /> : null}
            <View style={styles.sheetFill} />
            <View style={styles.grabber} />
            <Animated.View key={stepKey} entering={FadeIn.duration(MOTION.enter)} exiting={FadeOut.duration(120)} style={styles.sheetBody}>
              {children}
            </Animated.View>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

interface HubTitleProps {
  text: string;
  accent?: string;
  sub?: string;
  size?: number;
  center?: boolean;
}

/** Заголовок с акцентным словом (на сайте — градиентом, здесь — розово-сиреневым). */
export function HubTitle({ text, accent, sub, size = 24, center }: HubTitleProps) {
  return (
    <View style={center && styles.center}>
      <Text accessibilityRole="header" style={[styles.title, { fontSize: size, lineHeight: size * 1.18 }, center && styles.textCenter]}>
        {text}
        {accent ? <Text style={styles.accent}>{` ${accent}`}</Text> : null}
      </Text>
      {sub ? <Text style={[styles.sub, center && styles.textCenter]}>{sub}</Text> : null}
    </View>
  );
}

/** «ИЛИ ВОЙТИ ЧЕРЕЗ» с тающими линиями. */
export function OrDivider({ text = 'ИЛИ ВОЙТИ ЧЕРЕЗ' }: { text?: string }) {
  return (
    <View style={styles.divider} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.line, styles.lineLeft]} />
      <Text style={styles.dividerText}>{text}</Text>
      <View style={[styles.line, styles.lineRight]} />
    </View>
  );
}

interface FloatingLogoProps {
  source: ImageSourcePropType;
  size?: number;
  radius?: number;
  /** Свечение под знаком (у квадратной иконки приложения). */
  glow?: boolean;
}

/** Знак продукта: мягко парит (6 с), как осколки стекла на сайте. */
export function FloatingLogo({ source, size = 76, radius = 20, glow = true }: FloatingLogoProps) {
  const still = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (!still) t.value = withRepeat(withTiming(1, { duration: 3000, easing: MOTION.inOut }), -1, true);
  }, [still, t]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -5 * t.value }, { translateX: -3 * t.value }] }));
  return (
    <Animated.View style={[style, glow && styles.logoGlow, { borderRadius: radius }]}>
      <Image source={source} style={{ width: size, height: size, borderRadius: radius }} accessibilityIgnoresInvertColors />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: HID.bg },
  flex: { flex: 1 },
  scroll: { flexGrow: 1 },
  corner: { position: 'absolute', left: 16, zIndex: 2 },
  hero: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 26, paddingVertical: 28, minHeight: 220 },
  sheet: {
    width: '100%',
    maxWidth: SHEET_MAX,
    alignSelf: 'center',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    overflow: 'hidden',
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    paddingTop: 10,
  },
  sheetFill: { ...StyleSheet.absoluteFill, experimental_backgroundImage: GRADIENT.sheet, opacity: IS_IOS ? 0.86 : 1 },
  grabber: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.3)', marginBottom: 16 },
  sheetBody: { paddingHorizontal: 20, gap: 12 },
  center: { alignItems: 'center' },
  textCenter: { textAlign: 'center' },
  title: { color: HID.text, fontWeight: '800', letterSpacing: -0.3 },
  accent: { color: HID.pink },
  sub: { color: HID.muted, fontSize: 13.5, lineHeight: 19, marginTop: 6 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  line: { flex: 1, height: 1 },
  lineLeft: { experimental_backgroundImage: 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.16) 100%)' },
  lineRight: { experimental_backgroundImage: 'linear-gradient(90deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0) 100%)' },
  dividerText: { color: HID.faint, fontSize: 10, fontWeight: '600', letterSpacing: 1.4 },
  logoGlow: { boxShadow: '0 18px 40px -12px rgba(217,70,239,0.7), 0 0 0 1px rgba(255,255,255,0.12)' },
});
