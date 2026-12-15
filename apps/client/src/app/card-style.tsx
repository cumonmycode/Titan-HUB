// Карта и цвета: шесть карт резидента в горизонтальной ленте с «живой» картой в центре
// (наклон по гироскопу), соседние меньше, приглушены и развёрнуты в 3D. Выбранная карта
// красит всё приложение. У гостя, новичка и студента карта своя — лента как витрина.
import { useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Extrapolation, interpolate, type SharedValue, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { ClubCard, type ClubCardData } from '@/components/club-card';
import { GlassButton } from '@/components/glass';
import { SheetHeader, useCloseSheet } from '@/components/sheet';
import { canChooseCard, CARD_THEMES, RESIDENT_DESIGNS, useCardStyle } from '@/lib/card-style';
import { haptic } from '@/lib/haptics';
import { useWallet } from '@/lib/queries';
import { colors, space, type } from '@/lib/theme';

const CARDS = RESIDENT_DESIGNS.map((key) => CARD_THEMES[key]);

const GAP = 14;
const SIDE_PEEK = 44;
/** Запас под картой для её тени (0 18px 36px): лента обрезает всё за своими краями. */
const SHADOW_ROOM = 56;
const MAX_ITEM = 360;
/** Насколько соседние карты подтянуты к центру (доля ширины) — чтобы выглядывали из-за краёв. */
const NEIGHBOR_PULL = 0.08;

export default function CardStyleScreen() {
  const insets = useSafeAreaInsets();
  const close = useCloseSheet('/profile');
  const { width: screen } = useWindowDimensions();
  const { data: w } = useWallet();
  const current = useCardStyle((s) => s.design);
  const setDesign = useCardStyle((s) => s.setDesign);
  const allowed = canChooseCard(useCardStyle((s) => s.tier));
  const [initial] = useState(() => Math.max(0, CARDS.findIndex((c) => c.key === current)));
  const [index, setIndex] = useState(initial);
  const item = Math.min(screen - SIDE_PEEK * 2, MAX_ITEM);
  const step = item + GAP;
  const scrollX = useSharedValue(initial * step);

  const onScroll = useAnimatedScrollHandler((e) => { scrollX.set(e.contentOffset.x); });
  const last = CARDS.length - 1;
  const onIndex = (next: number) => { haptic.select(); setIndex(next); };
  // Название и кнопка меняются прямо по ходу прокрутки — как щелчки колеса выбора.
  useAnimatedReaction(
    () => Math.max(0, Math.min(last, Math.round(scrollX.get() / step))),
    (next, prev) => { if (prev !== null && next !== prev) scheduleOnRN(onIndex, next); },
  );

  const data: ClubCardData = {
    club: w?.club.name ?? 'Клуб',
    nickname: w?.profile.nickname ?? 'гость',
    tierLabel: allowed ? (w?.tier.label ?? 'Резидент') : 'Резидент',
    bonus: w?.bonus ?? 1240,
    bonusHidden: w?.bonusHidden ?? false,
  };
  const option = CARDS[index] ?? CARDS[0]!;
  const selected = allowed && option.key === current;

  return (
    <View style={styles.root}>
      <SheetHeader title="Карта и цвета" onClose={close} />
      {/* Несплющиваемая обёртка: шторка iOS иначе растянула бы горизонтальную ленту. */}
      <View collapsable={false} style={[styles.body, { paddingBottom: insets.bottom + space.lg }]}>
        <Animated.ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={step}
          decelerationRate="fast"
          contentOffset={{ x: initial * step, y: 0 }}
          contentContainerStyle={{ paddingHorizontal: (screen - item) / 2, gap: GAP }}
          onScroll={onScroll}
          scrollEventThrottle={16}
          style={styles.carousel}
        >
          {CARDS.map((c, i) => (
            <CarouselItem key={c.key} i={i} step={step} width={item} scrollX={scrollX}>
              <ClubCard data={data} variant={c.key} interactive={false} motion={i === index} />
            </CarouselItem>
          ))}
        </Animated.ScrollView>

        <View style={styles.dots}>
          {CARDS.map((c, i) => <View key={c.key} style={[styles.dot, i === index && [styles.dotOn, { backgroundColor: option.soft }]]} />)}
        </View>
        <Text style={styles.title}>{option.title}</Text>
        <Text style={styles.text}>{option.text}</Text>
        <Text style={styles.hint}>
          {allowed ? 'Под карту перекрасится всё приложение' : 'Карты на выбор открываются со статусом «Резидент»'}
        </Text>

        <View style={styles.action}>
          {allowed ? (
            <GlassButton
              title={selected ? 'Выбрана' : `Выбрать «${option.title}»`}
              icon={selected ? 'check' : undefined}
              variant={selected ? 'secondary' : 'primary'}
              onPress={() => {
                if (selected) { close(); return; }
                haptic.success();
                setDesign(RESIDENT_DESIGNS[index] ?? 'neon');
              }}
            />
          ) : (
            <GlassButton title="Понятно" variant="secondary" onPress={close} />
          )}
        </View>
      </View>
    </View>
  );
}

/** Карта в ленте: в центре — крупно и ярко, по краям — меньше, тусклее и развёрнута к центру. */
function CarouselItem({ i, step, width, scrollX, children }: {
  i: number; step: number; width: number; scrollX: SharedValue<number>; children: React.ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const pos = (scrollX.get() - i * step) / step;
    return {
      opacity: interpolate(Math.abs(pos), [0, 1], [1, 0.45], Extrapolation.CLAMP),
      transform: [
        { translateX: interpolate(pos, [-1, 0, 1], [-width * NEIGHBOR_PULL, 0, width * NEIGHBOR_PULL], Extrapolation.CLAMP) },
        { perspective: 900 },
        { scale: interpolate(Math.abs(pos), [0, 1], [1, 0.86], Extrapolation.CLAMP) },
        { rotateY: `${interpolate(pos, [-1, 0, 1], [-18, 0, 18], Extrapolation.CLAMP)}deg` },
      ],
    };
  });
  return <Animated.View style={[{ width }, style]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { flex: 1, justifyContent: 'center' },
  // Отрицательный отступ возвращает точки к карте — тень под ними не обрезается.
  carousel: { flexGrow: 0, paddingTop: space.xl, paddingBottom: SHADOW_ROOM, marginBottom: space.xl - SHADOW_ROOM },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: space.sm },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.22)' },
  dotOn: { width: 18 },
  title: { ...StyleSheet.flatten(type.title), textAlign: 'center', marginTop: space.xl },
  text: { ...StyleSheet.flatten(type.callout), color: colors.textSecondary, textAlign: 'center', marginTop: space.xs, paddingHorizontal: space.xl },
  hint: { ...StyleSheet.flatten(type.caption), color: colors.textMuted, textAlign: 'center', marginTop: space.sm },
  action: { paddingHorizontal: space.xl, marginTop: space.xxl },
});
