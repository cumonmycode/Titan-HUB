// Лента событий по дням (lib/timeline.ts): вечер с чеком — карточка с суммой и бонусами,
// операции подряд — одна группа строк, новости клуба — карточки в цвет карты.
// Всё открывается шторкой: чек, операция, новость.
import { useRouter } from 'expo-router';
import { Fragment } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { alpha, useCardTheme } from '@/lib/card-style';
import { bonus, clock, money, plural } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { colors, radius, space, type } from '@/lib/theme';
import type { CheckEntry, NoticeEntry, OperationEntry, TimelineDay, TimelineEntry } from '@/lib/timeline';
import type { FeedItem, NotificationKind } from '@/lib/types';

import { Icon, type IconName } from './icon';
import { Tap } from './tap';
import { Divider, IconTile, Surface } from './ui';

interface Look { icon: IconName; color: string }

export const OPERATION_LOOK: Record<string, Look> = {
  deposit: { icon: 'deposit', color: colors.green },
  payment: { icon: 'receipt', color: colors.violetLight },
  withdrawal: { icon: 'withdrawal', color: colors.amber },
  refund: { icon: 'refund', color: colors.cyan },
  bonus_accrual: { icon: 'bonus', color: colors.gold },
  bonus_spend: { icon: 'sparkles', color: colors.pink },
};
const OPERATION_FALLBACK: Look = { icon: 'money', color: colors.textSecondary };
export const operationLook = (item: FeedItem): Look => OPERATION_LOOK[item.type] ?? OPERATION_FALLBACK;

export const NOTICE_LOOK: Record<NotificationKind, Look & { label: string }> = {
  bonus: { icon: 'bonus', color: colors.gold, label: 'Бонусы' },
  deposit: { icon: 'deposit', color: colors.green, label: 'Депозит' },
  debt: { icon: 'alert', color: colors.red, label: 'Долг' },
  payment: { icon: 'paid', color: colors.greenBright, label: 'Оплата' },
  tier: { icon: 'trophy', color: colors.gold, label: 'Статус' },
  fund: { icon: 'fund', color: colors.amber, label: 'Взнос' },
  news: { icon: 'news', color: colors.pink, label: 'Новости клуба' },
  stream: { icon: 'live', color: colors.red, label: 'Трансляция' },
  system: { icon: 'inbox', color: colors.textSecondary, label: 'Сообщение клуба' },
};

/** «+64 ⭐» / «−1 280 ₽» и цвет суммы. */
export function amountOf(item: FeedItem): { text: string; color: string } {
  const positive = item.sign > 0;
  if (item.unit === 'bonus') return { text: `${positive ? '+' : '−'}${bonus(item.amount)} ⭐`, color: positive ? colors.gold : colors.pink };
  return { text: money(item.sign * item.amount, true), color: positive ? colors.greenBright : colors.text };
}

export const bonusWord = (n: number) => plural(n, 'бонус', 'бонуса', 'бонусов');

export function TimelineDayBlock({ day }: { day: TimelineDay }) {
  // Операции подряд — одной группой, остальное — отдельными карточками.
  const blocks: (TimelineEntry | OperationEntry[])[] = [];
  for (const e of day.entries) {
    const last = blocks[blocks.length - 1];
    if (e.kind === 'operation' && Array.isArray(last)) last.push(e);
    else blocks.push(e.kind === 'operation' ? [e] : e);
  }
  return (
    <View style={styles.day}>
      <Text style={styles.dayTitle} accessibilityRole="header">{day.title}</Text>
      {blocks.map((b) => Array.isArray(b)
        ? <OperationGroup key={b[0]!.id} entries={b} />
        : b.kind === 'check' ? <CheckCard key={b.id} entry={b} /> : <NoticeCard key={b.id} entry={b as NoticeEntry} />)}
    </View>
  );
}

function CheckCard({ entry }: { entry: CheckEntry }) {
  const router = useRouter();
  const theme = useCardTheme();
  const label = `Вечер в клубе, ${clock(entry.at)}, чек ${money(entry.paid)}${entry.bonusEarned ? `, начислено ${bonus(entry.bonusEarned)} ${bonusWord(entry.bonusEarned)}` : ''}`;
  return (
    <Tap onPress={() => router.push({ pathname: '/check/[id]', params: { id: entry.checkId } })} scaleTo={0.98}
      accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Открыть чек">
      <Surface style={styles.check}>
        <View style={styles.row}>
          <View style={[styles.checkIcon, { backgroundColor: alpha(theme.accent, 0.2) }]}>
            <Icon name="evenings" size={20} color={theme.soft} />
          </View>
          <View style={styles.flex}>
            <Text style={type.headline} numberOfLines={1}>Вечер в клубе</Text>
            <Text style={styles.sub}>{clock(entry.at)} · чек</Text>
          </View>
          <Text style={styles.checkSum}>{entry.paid ? money(-entry.paid, true) : 'Без оплаты'}</Text>
          <Icon name="chevron" size={12} color={colors.textMuted} weight="bold" />
        </View>
        {entry.bonusEarned || entry.bonusSpent ? (
          <View style={styles.chips}>
            {entry.bonusEarned ? <Chip color={colors.gold} text={`+${bonus(entry.bonusEarned)} ${bonusWord(entry.bonusEarned)}`} /> : null}
            {entry.bonusSpent ? <Chip color={colors.pink} text={`−${bonus(entry.bonusSpent)} ${bonusWord(entry.bonusSpent)} оплачено`} /> : null}
          </View>
        ) : null}
      </Surface>
    </Tap>
  );
}

function Chip({ color, text }: { color: string; text: string }) {
  return (
    <View style={[styles.chip, { backgroundColor: `${color}1f`, borderColor: `${color}4d` }]}>
      <Text style={[styles.chipText, { color }]}>{text}</Text>
    </View>
  );
}

function OperationGroup({ entries }: { entries: OperationEntry[] }) {
  return (
    <Surface style={styles.group}>
      {entries.map((e, i) => (
        <Fragment key={e.id}>
          {i > 0 ? <Divider inset={ROW_INSET} /> : null}
          <OperationRow item={e.item} />
        </Fragment>
      ))}
    </Surface>
  );
}

const ROW_INSET = space.lg + 38 + space.md;

export function OperationRow({ item }: { item: FeedItem }) {
  const router = useRouter();
  const look = operationLook(item);
  const amount = amountOf(item);
  return (
    <Pressable
      onPress={() => { haptic.tap(); router.push({ pathname: '/operation/[id]', params: { id: item.id } }); }}
      style={({ pressed }) => [styles.op, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${amount.text}`}
    >
      <IconTile name={look.icon} color={look.color} size={38} />
      <View style={styles.flex}>
        <Text style={styles.opTitle} numberOfLines={1}>{item.title}</Text>
        <Text style={styles.sub}>{clock(item.createdAt)}</Text>
      </View>
      <Text style={[styles.opAmount, { color: amount.color }]}>{amount.text}</Text>
    </Pressable>
  );
}

function NoticeCard({ entry }: { entry: NoticeEntry }) {
  const router = useRouter();
  const theme = useCardTheme();
  const n = entry.notice;
  const look = NOTICE_LOOK[n.kind] ?? NOTICE_LOOK.system;
  const news = n.kind === 'news';
  const tint = news ? theme.accent : look.color;
  return (
    <Tap onPress={() => router.push({ pathname: '/news/[id]', params: { id: n.id } })} scaleTo={0.98}
      accessibilityRole="button" accessibilityLabel={`${look.label}${n.isRead ? '' : ', новое'}: ${n.title}. ${n.body}`}>
      <Surface style={[styles.notice, {
        borderColor: alpha(tint, 0.3),
        experimental_backgroundImage: `linear-gradient(135deg, ${alpha(tint, news ? 0.26 : 0.16)} 0%, ${alpha(news ? theme.accent2 : tint, 0.05)} 100%)`,
      }]}>
        <View style={styles.row}>
          <Icon name={look.icon} size={14} color={news ? theme.soft : look.color} />
          <Text style={[styles.noticeLabel, { color: news ? theme.soft : look.color }]} numberOfLines={1}>{look.label}</Text>
          <Text style={styles.noticeTime}>{clock(n.createdAt)}</Text>
          {n.isRead ? null : <View style={[styles.unread, { backgroundColor: theme.accent }]} />}
        </View>
        <Text style={[type.headline, styles.noticeTitle]} numberOfLines={2}>{n.title}</Text>
        {n.body ? <Text style={styles.noticeBody} numberOfLines={2}>{n.body}</Text> : null}
      </Surface>
    </Tap>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  day: { gap: space.sm + 2, marginTop: space.xl },
  dayTitle: { ...StyleSheet.flatten(type.overline), marginLeft: space.xs },
  sub: { color: colors.textSecondary, fontSize: 12.5, marginTop: 2 },
  check: { borderRadius: radius.tile, padding: space.lg, gap: space.md },
  checkIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderCurve: 'continuous' },
  checkSum: { color: colors.text, fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginLeft: 40 + space.md },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
  chipText: { fontSize: 12.5, fontWeight: '700' },
  group: { borderRadius: radius.tile, overflow: 'hidden' },
  op: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg, minHeight: 62 },
  pressed: { backgroundColor: 'rgba(255,255,255,0.07)' },
  opTitle: { color: colors.text, fontSize: 15.5, fontWeight: '600' },
  opAmount: { fontSize: 15.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
  notice: { borderRadius: radius.tile, padding: space.lg },
  noticeLabel: { flex: 1, fontSize: 12, fontWeight: '800', letterSpacing: 0.4, textTransform: 'uppercase', marginLeft: -space.sm },
  noticeTime: { color: colors.textMuted, fontSize: 12, fontVariant: ['tabular-nums'] },
  unread: { width: 8, height: 8, borderRadius: 4, marginLeft: -space.xs },
  noticeTitle: { marginTop: space.sm },
  noticeBody: { ...StyleSheet.flatten(type.callout), color: colors.textSecondary, marginTop: 3 },
});
