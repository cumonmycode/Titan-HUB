// Шторка записи клуба из ленты: новость, эфир, статус, взнос, долг. Крупная обложка в
// цветах карты, полный текст и одна кнопка — куда ведёт запись (оплатить, смотреть эфир,
// открыть чек). Открыли — запись прочитана.
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useEffectEvent } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassButton } from '@/components/glass';
import { Icon, type IconName } from '@/components/icon';
import { SheetHeader, useCloseSheet } from '@/components/sheet';
import { NOTICE_LOOK } from '@/components/timeline';
import { EmptyState } from '@/components/ui';
import { alpha, useCardTheme } from '@/lib/card-style';
import { calendarDate, clock } from '@/lib/format';
import { setBadge } from '@/lib/push';
import { useMarkRead, useNotifications } from '@/lib/queries';
import { colors, GUTTER, MAX_WIDTH, radius, space, type } from '@/lib/theme';
import type { ClientNotification } from '@/lib/types';

/** Шторка успевает уехать, прежде чем откроется экран, на который ведёт запись. */
const CLOSE_DELAY_MS = 350;

interface Action { title: string; icon: IconName; href: Href; replace?: boolean }

function actionFor(n: ClientNotification): Action | null {
  const m = n.meta;
  switch (m.screen) {
    case 'check':
      return typeof m.checkId === 'string' ? { title: 'Открыть чек', icon: 'receipt', href: { pathname: '/check/[id]', params: { id: m.checkId } } } : null;
    case 'pay':
      return { title: 'Оплатить', icon: 'pay', href: { pathname: '/pay', params: typeof m.purpose === 'string' ? { purpose: m.purpose } : {} } };
    case 'stream':
      return { title: 'Смотреть эфир', icon: 'play', href: '/stream' };
    case 'evenings':
      return { title: 'Мои вечера', icon: 'evenings', href: '/evenings' };
    case 'history':
      return { title: 'Открыть историю', icon: 'history', href: '/history', replace: true };
    default:
      return null;
  }
}

export default function NewsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const close = useCloseSheet();
  const theme = useCardTheme();
  const list = useNotifications();
  const markRead = useMarkRead();
  const n = list.data?.pages.flatMap((p) => p.items).find((x) => x.id === id);

  const read = useEffectEvent((notice: ClientNotification) => {
    markRead.mutate([notice.id], { onSuccess: (r) => void setBadge(r.unread) });
  });
  useEffect(() => {
    if (n && !n.isRead) read(n);
  }, [n]);

  if (!n) {
    return (
      <View style={styles.root}>
        <SheetHeader title="Запись клуба" onClose={close} />
        {list.isLoading ? <ActivityIndicator color={theme.soft} style={styles.loader} /> : (
          <EmptyState icon="news" title="Запись не найдена" text="Возможно, клуб её уже убрал">
            <GlassButton title="Закрыть" variant="secondary" onPress={close} />
          </EmptyState>
        )}
      </View>
    );
  }

  const look = NOTICE_LOOK[n.kind] ?? NOTICE_LOOK.system;
  const tint = n.kind === 'news' ? theme.accent : look.color;
  const action = actionFor(n);
  const go = (a: Action) => {
    close();
    setTimeout(() => (a.replace ? router.navigate(a.href) : router.push(a.href)), CLOSE_DELAY_MS);
  };

  return (
    <View style={styles.root}>
      <SheetHeader title={look.label} onClose={close} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xxl }]}>
        <View style={styles.column}>
          <View style={[styles.cover, {
            borderColor: alpha(tint, 0.35),
            experimental_backgroundImage: `linear-gradient(140deg, ${alpha(tint, 0.42)} 0%, ${alpha(n.kind === 'news' ? theme.accent2 : tint, 0.12)} 100%)`,
          }]}>
            <View style={[styles.coverIcon, { backgroundColor: alpha(tint, 0.3) }]}>
              <Icon name={look.icon} size={22} color={n.kind === 'news' ? theme.ink : look.color} />
            </View>
            <Text style={styles.title}>{n.title}</Text>
            <Text style={styles.date}>{calendarDate(n.createdAt)}, {clock(n.createdAt)}</Text>
          </View>

          {n.body ? <Text style={styles.body} selectable>{n.body}</Text> : null}

          {action ? <GlassButton title={action.title} icon={action.icon} onPress={() => go(action)} style={styles.action} /> : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: GUTTER },
  column: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  loader: { marginTop: 60 },
  cover: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, padding: space.xl, gap: space.sm, borderCurve: 'continuous' },
  coverIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
  title: { ...StyleSheet.flatten(type.title), fontSize: 26, lineHeight: 31 },
  date: { color: 'rgba(255,255,255,0.7)', fontSize: 13.5, fontWeight: '600' },
  body: { ...StyleSheet.flatten(type.body), color: colors.textBody, marginTop: space.xl, lineHeight: 24 },
  action: { marginTop: space.xxl },
});
