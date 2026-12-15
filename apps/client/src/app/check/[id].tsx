// Шторка чека: сумма и статус, состав «бумажным» чеком, чем оплачено, сколько бонусов
// начислено и когда сгорят, вопрос по чеку — в бот клуба.
import { useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassButton } from '@/components/glass';
import { Icon, type IconName } from '@/components/icon';
import { SheetHeader, useCloseSheet } from '@/components/sheet';
import { bonusWord } from '@/components/timeline';
import { EmptyState, IconTile, Surface } from '@/components/ui';
import { errorText } from '@/lib/api';
import { alpha, useCardTheme } from '@/lib/card-style';
import { bonus, calendarDate, clock, money } from '@/lib/format';
import { openClubBot } from '@/lib/links';
import { cachedFeedItems, useCheck, useWallet } from '@/lib/queries';
import { colors, GUTTER, MAX_WIDTH, radius, space, type } from '@/lib/theme';
import { operationEntries } from '@/lib/timeline';
import type { CheckDetail } from '@/lib/types';

const PAY: Record<string, { label: string; icon: IconName; color: string }> = {
  cash: { label: 'Наличными', icon: 'money', color: colors.green },
  card: { label: 'Картой', icon: 'wallet', color: colors.cyan },
  transfer: { label: 'Переводом', icon: 'arrow', color: colors.cyan },
  sbp: { label: 'Через СБП', icon: 'bolt', color: colors.cyan },
  bonus: { label: 'Бонусами', icon: 'bonus', color: colors.gold },
  deposit: { label: 'С депозита', icon: 'deposit', color: colors.green },
  debt: { label: 'В долг', icon: 'debt', color: colors.red },
  certificate: { label: 'Сертификатом', icon: 'birthday', color: colors.pink },
  split: { label: 'Раздельно', icon: 'fund', color: colors.textSecondary },
};

const DAY_MS = 86_400_000;

export default function CheckScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const close = useCloseSheet();
  const theme = useCardTheme();
  const q = useCheck(id);
  const d = q.data;
  const opened = d ? d.check.createdAt : null;
  const closed = d?.check.closedAt ?? null;

  return (
    <View style={styles.root}>
      <SheetHeader title={opened ? `Чек · ${calendarDate(opened)}` : 'Чек'} onClose={close} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xxl }]}>
        <View style={styles.column}>
          {q.isLoading ? <ActivityIndicator color={theme.soft} style={styles.loader} />
            : !d ? (
              <EmptyState icon="receipt" title="Чек не найден" text={q.error ? errorText(q.error) : undefined}>
                <GlassButton title="Закрыть" variant="secondary" onPress={close} />
              </EmptyState>
            ) : (
              <>
                <View style={styles.hero}>
                  <Text style={styles.total}>{money(d.check.totalAmount)}</Text>
                  <View style={[styles.status, { backgroundColor: closed ? `${colors.green}22` : `${colors.amber}22` }]}>
                    <Icon name={closed ? 'paid' : 'pending'} size={13} color={closed ? colors.green : colors.amber} />
                    <Text style={[styles.statusText, { color: closed ? colors.green : colors.amber }]}>{closed ? 'Оплачен' : 'Открыт'}</Text>
                  </View>
                  <Text style={styles.when}>{closed ? `${clock(d.check.createdAt)} – ${clock(closed)}` : `с ${clock(d.check.createdAt)}`}</Text>
                </View>

                <Receipt detail={d} />
                {d.payments.length ? <Payments detail={d} /> : null}
                <BonusNote checkId={id} at={closed ?? d.check.createdAt} accent={theme.soft} />

                <GlassButton title="Вопрос по чеку — в бот клуба" icon="chat" variant="secondary" onPress={openClubBot} style={styles.ask} />
              </>
            )}
        </View>
      </ScrollView>
    </View>
  );
}

function Receipt({ detail: d }: { detail: CheckDetail }) {
  const subtotal = d.items.reduce((s, i) => s + i.lineTotal, 0);
  const tip = d.check.tipAmount ?? 0;
  return (
    <View style={styles.block}>
      <Text style={styles.blockTitle}>Состав</Text>
      <Surface style={styles.paper}>
        {d.items.map((it, i) => (
          <View key={i} style={styles.line}>
            <Text style={styles.itemName}>{it.name}</Text>
            {it.quantity > 1 ? <Text style={styles.qty}>×{it.quantity}</Text> : null}
            <Text style={styles.itemSum}>{money(it.lineTotal)}</Text>
          </View>
        ))}
        <View style={styles.dashed} />
        {d.discounts.length ? (
          <>
            <View style={styles.line}>
              <Text style={[styles.itemName, styles.muted]}>Сумма</Text>
              <Text style={[styles.itemSum, styles.muted]}>{money(subtotal)}</Text>
            </View>
            {d.discounts.map((ds, i) => (
              <View key={i} style={styles.line}>
                <Text style={[styles.itemName, styles.discount]}>Скидка{ds.name ? ` «${ds.name}»` : ''}</Text>
                <Text style={[styles.itemSum, styles.discount]}>−{money(ds.amount)}</Text>
              </View>
            ))}
          </>
        ) : null}
        {tip > 0 ? (
          <View style={styles.line}>
            <Text style={[styles.itemName, styles.tip]}>Чаевые</Text>
            <Text style={[styles.itemSum, styles.tip]}>+{money(tip)}</Text>
          </View>
        ) : null}
        <View style={styles.totalRow}>
          <Text style={type.headline}>Итого</Text>
          <Text style={styles.totalSmall}>{money(d.check.totalAmount)}</Text>
        </View>
      </Surface>
    </View>
  );
}

function Payments({ detail: d }: { detail: CheckDetail }) {
  return (
    <View style={styles.block}>
      <Text style={styles.blockTitle}>Оплата</Text>
      <Surface style={styles.group}>
        {d.payments.map((p, i) => {
          const look = PAY[p.method] ?? { label: p.method, icon: 'money' as IconName, color: colors.textSecondary };
          return (
            <View key={i} style={[styles.payRow, i > 0 && styles.payDivider]}>
              <IconTile name={look.icon} color={look.color} size={34} />
              <Text style={[styles.payLabel, styles.flex]}>{look.label}</Text>
              <Text style={styles.payAmount}>{p.method === 'bonus' ? `${bonus(p.amount)} ⭐` : money(p.amount)}</Text>
            </View>
          );
        })}
      </Surface>
    </View>
  );
}

/** Сколько бонусов пришло за чек — из ленты (на сервере бонусы чек не помнят, см. lib/timeline). */
function BonusNote({ checkId, at, accent }: { checkId: string; at: string; accent: string }) {
  const rules = useWallet().data?.bonusRules;
  const entry = operationEntries(cachedFeedItems()).find((e) => e.kind === 'check' && e.checkId === checkId);
  const earned = entry?.kind === 'check' ? entry.bonusEarned : 0;
  if (!earned) return null;
  const parts = [
    rules?.accrualPercent ? `${rules.accrualPercent}% от чека` : null,
    rules?.expiryDays ? `сгорят ${calendarDate(new Date(Date.parse(at) + rules.expiryDays * DAY_MS).toISOString())}` : null,
  ].filter(Boolean);
  return (
    <Surface style={[styles.bonus, { borderColor: alpha(colors.gold, 0.35), backgroundColor: alpha(colors.gold, 0.1) }]}>
      <IconTile name="bonus" color={colors.gold} size={38} />
      <View style={styles.flex}>
        <Text style={type.headline}>+{bonus(earned)} {bonusWord(earned)} начислено</Text>
        {parts.length ? <Text style={[type.caption, { color: accent }]}>{parts.join(' · ')}</Text> : null}
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  content: { paddingHorizontal: GUTTER },
  column: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  loader: { marginTop: 60 },
  hero: { alignItems: 'center', gap: space.sm, paddingVertical: space.md },
  total: { color: colors.text, fontSize: 44, lineHeight: 50, fontWeight: '800', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  status: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 5, borderRadius: 999 },
  statusText: { fontSize: 13, fontWeight: '700' },
  when: { ...StyleSheet.flatten(type.caption) },
  block: { marginTop: space.xl, gap: space.sm },
  blockTitle: { ...StyleSheet.flatten(type.overline), marginLeft: space.xs },
  paper: { borderRadius: radius.tile, paddingHorizontal: space.lg, paddingVertical: space.md },
  dashed: { borderBottomWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.18)', marginVertical: space.sm },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, paddingVertical: 5 },
  itemName: { flex: 1, color: colors.textBody, fontSize: 15 },
  qty: { color: colors.textSecondary, fontSize: 13, fontVariant: ['tabular-nums'] },
  itemSum: { color: colors.textBody, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'], minWidth: 72, textAlign: 'right' },
  muted: { color: colors.textSecondary },
  discount: { color: colors.amber },
  tip: { color: colors.green },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: space.sm },
  totalSmall: { color: colors.text, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  group: { borderRadius: radius.tile, overflow: 'hidden' },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  payDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.10)' },
  payLabel: { color: colors.text, fontSize: 15.5, fontWeight: '600' },
  payAmount: { color: colors.text, fontSize: 15.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
  bonus: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.lg, padding: space.lg, borderRadius: radius.tile },
  ask: { marginTop: space.xl },
});
