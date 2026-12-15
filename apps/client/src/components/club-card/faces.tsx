// Лицевая сторона карты клуба: фон с линиями шляпы (assets/images/cards — из макета
// «Живое стекло»), блик от наклона, название клуба, статус и бонусный баланс.
// Блик двигается от наклона (tx, ty: −1…1).
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { RollingNumber } from '@/components/rolling-number';
import type { CardTheme } from '@/lib/card-style';
import { bonus as fmtBonus } from '@/lib/format';

import { CARD_RATIO, type FaceProps } from './shared';

/** Карта фиксированной высоты: крупный системный шрифт растёт не больше чем на 15 %. */
const FS = 1.15;
// Локальная копия для worklet-ов (они захватывают значения, а не модули).
const RATIO = CARD_RATIO;

/** Мягкое пятно света, скользящее против наклона, — карта «ловит» свет, как в Wallet. */
function Glare({ tx, ty, width }: Pick<FaceProps, 'tx' | 'ty' | 'width'>) {
  const style = useAnimatedStyle(() => {
    const w = width.get();
    const h = w / RATIO;
    const size = w * 1.6;
    return {
      width: size,
      height: size,
      transform: [
        { translateX: w * 0.5 - size / 2 - tx.get() * w * 0.45 },
        { translateY: h * 0.2 - size / 2 - ty.get() * h * 0.55 },
      ],
    };
  });
  return <Animated.View style={[styles.glare, style]} />;
}

export function CardFace({ theme, data, tx, ty, width }: FaceProps & { theme: CardTheme }) {
  const ink = { color: theme.ink };
  return (
    <View style={StyleSheet.absoluteFill}>
      <Image source={theme.texture} style={StyleSheet.absoluteFill} contentFit="cover" />
      <View style={[StyleSheet.absoluteFill, styles.sheen]} />
      <Glare tx={tx} ty={ty} width={width} />
      <View style={[StyleSheet.absoluteFill, styles.edge]} />
      <View style={styles.content}>
        <View style={styles.row}>
          <Text maxFontSizeMultiplier={FS} style={[styles.club, ink]} numberOfLines={1}>{data.club.toUpperCase()}</Text>
          <View style={[styles.pill, { backgroundColor: theme.pill, borderColor: theme.pillBorder }]}>
            <Text maxFontSizeMultiplier={FS} style={[styles.pillText, { color: theme.pillText }]} numberOfLines={1}>{data.tierLabel}</Text>
          </View>
        </View>
        {data.bonusHidden ? (
          <Text maxFontSizeMultiplier={FS} style={[styles.nick, ink]} numberOfLines={1}>@{data.nickname || 'гость'}</Text>
        ) : (
          <View>
            <Text maxFontSizeMultiplier={FS} style={[styles.label, ink]}>Бонусы</Text>
            <RollingNumber value={data.bonus} format={fmtBonus} style={[styles.value, ink]} maxFontSizeMultiplier={FS} />
            {data.expiring ? <Text maxFontSizeMultiplier={FS} style={[styles.expiring, ink]} numberOfLines={1}>{data.expiring}</Text> : null}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, paddingVertical: 18, paddingHorizontal: 20, justifyContent: 'space-between' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  sheen: {
    experimental_backgroundImage: 'linear-gradient(115deg, rgba(255,255,255,0) 32%, rgba(255,255,255,0.12) 44%, rgba(255,255,255,0) 56%)',
  },
  edge: {
    borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.35)',
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.35)',
  },
  glare: {
    position: 'absolute', top: 0, left: 0, borderRadius: 9999, opacity: 0.55,
    experimental_backgroundImage: 'radial-gradient(circle at center, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0.06) 35%, rgba(255,255,255,0) 62%)',
  },
  club: { flexShrink: 1, fontSize: 13.5, fontWeight: '800', letterSpacing: 3 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, maxWidth: 150 },
  pillText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4, opacity: 0.75 },
  value: { fontSize: 32, lineHeight: 36, fontWeight: '800', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  expiring: { fontSize: 11.5, fontWeight: '600', opacity: 0.75, marginTop: 1 },
  nick: { fontSize: 17, fontWeight: '700', letterSpacing: 0.3 },
});
