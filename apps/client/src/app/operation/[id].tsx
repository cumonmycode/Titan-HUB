// Шторка операции из ленты или истории: сумма, что это было, когда, по какому счёту,
// и вопрос по операции — в бот клуба. Операция берётся из уже загруженных лент.
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassButton } from '@/components/glass';
import { SheetHeader, useCloseSheet } from '@/components/sheet';
import { amountOf, operationLook } from '@/components/timeline';
import { EmptyState, IconTile, Surface } from '@/components/ui';
import { calendarDate, clock } from '@/lib/format';
import { openClubBot } from '@/lib/links';
import { cachedFeedItems, useWallet } from '@/lib/queries';
import { colors, GUTTER, MAX_WIDTH, radius, space, type } from '@/lib/theme';
import type { FeedItem } from '@/lib/types';

const KIND: Record<string, string> = {
  deposit: 'Пополнение депозита',
  payment: 'Оплата',
  withdrawal: 'Списание',
  refund: 'Возврат',
  bonus_accrual: 'Начисление бонусов',
  bonus_spend: 'Оплата бонусами',
};

const DAY_MS = 86_400_000;

export default function OperationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const close = useCloseSheet();
  const item = cachedFeedItems().find((i) => i.id === id);

  return (
    <View style={[styles.root, { paddingBottom: insets.bottom + space.lg }]}>
      <SheetHeader title={item ? (KIND[item.type] ?? 'Операция') : 'Операция'} onClose={close} />
      <View style={styles.column}>
        {item ? <Details item={item} /> : (
          <EmptyState icon="receipt" title="Операция не найдена" text="Обновите ленту и откройте её снова">
            <GlassButton title="Закрыть" variant="secondary" onPress={close} />
          </EmptyState>
        )}
      </View>
    </View>
  );
}

function Details({ item }: { item: FeedItem }) {
  const rules = useWallet().data?.bonusRules;
  const look = operationLook(item);
  const amount = amountOf(item);
  const expires = item.type === 'bonus_accrual' && rules?.expiryDays
    ? calendarDate(new Date(Date.parse(item.createdAt) + rules.expiryDays * DAY_MS).toISOString())
    : null;
  const rows: [string, string][] = [
    ['Когда', `${calendarDate(item.createdAt)}, ${clock(item.createdAt)}`],
    ['Счёт', item.unit === 'bonus' ? 'Бонусный счёт' : item.type === 'deposit' || item.type === 'withdrawal' ? 'Депозит' : 'Деньги'],
    ...(expires ? [['Сгорят', expires] as [string, string]] : []),
    ['Номер операции', item.id.split(':').pop()!.slice(0, 8).toUpperCase()],
  ];
  return (
    <>
      <View style={styles.hero}>
        <IconTile name={look.icon} color={look.color} size={56} />
        <Text style={[styles.amount, { color: amount.color === colors.text ? colors.text : amount.color }]}>{amount.text}</Text>
        <Text style={styles.title}>{item.title}</Text>
      </View>
      <Surface style={styles.group}>
        {rows.map(([k, v], i) => (
          <View key={k} style={[styles.row, i > 0 && styles.divider]}>
            <Text style={styles.key}>{k}</Text>
            <Text style={styles.value} selectable>{v}</Text>
          </View>
        ))}
      </Surface>
      <GlassButton title="Вопрос по операции — в бот клуба" icon="chat" variant="secondary" onPress={openClubBot} style={styles.ask} />
    </>
  );
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: GUTTER },
  column: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  hero: { alignItems: 'center', gap: space.sm, paddingTop: space.sm, paddingBottom: space.xl },
  amount: { fontSize: 40, lineHeight: 46, fontWeight: '800', letterSpacing: -1, fontVariant: ['tabular-nums'], marginTop: space.sm },
  title: { ...StyleSheet.flatten(type.callout), color: colors.textSecondary, textAlign: 'center' },
  group: { borderRadius: radius.tile, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 14 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.10)' },
  key: { color: colors.textSecondary, fontSize: 15 },
  value: { color: colors.text, fontSize: 15, fontWeight: '600', flexShrink: 1, textAlign: 'right', fontVariant: ['tabular-nums'] },
  ask: { marginTop: space.xl },
});
