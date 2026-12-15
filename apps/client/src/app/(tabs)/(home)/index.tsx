// Главная. У каждого действия — ровно одно место:
// • карта клуба — клуб, статус и бонусы; нажатие открывает бонусную программу;
// • плитка «Депозит» — баланс и единственная кнопка пополнения;
// • вторая плитка — то, что нужно оплатить (долг, взнос), а если долгов нет — игровые вечера;
// • «В эфире» — плашка, только пока идёт трансляция клуба;
// • «Лента» — вечера с чеками, операции и новости клуба вместе, по дням; каждая запись
//   открывается шторкой. Отдельной ленты уведомлений нет — новости живут здесь.
import { Stack, useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { ClubCard } from '@/components/club-card';
import { gamesWord } from '@/components/evenings';
import { GlassButton, GlassIconButton } from '@/components/glass';
import { Icon } from '@/components/icon';
import { LiveBadge } from '@/components/live-badge';
import { RollingNumber } from '@/components/rolling-number';
import { TabScroll } from '@/components/screen';
import { Tap } from '@/components/tap';
import { TimelineDayBlock } from '@/components/timeline';
import { EmptyState, IconTile, SectionHeader, Skeleton, Surface } from '@/components/ui';
import { errorText } from '@/lib/api';
import { alpha, useCardTheme } from '@/lib/card-style';
import { summarize } from '@/lib/evenings';
import { bonus, inDays, money, plural } from '@/lib/format';
import { refreshMoney, useEvenings, useFeed, useNotifications, useStream, useWallet } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { colors, radius, space, type } from '@/lib/theme';
import { buildTimeline, groupTimeline } from '@/lib/timeline';
import type { Wallet } from '@/lib/types';

/** Сколько записей ленты на главной; остальное — во вкладке «История». */
const TIMELINE_LIMIT = 14;

function greeting(demo: boolean): string {
  const hour = new Date().getHours();
  const hello = hour < 5 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер';
  return demo ? `${hello} · демо` : hello;
}

export default function HomeScreen() {
  const router = useRouter();
  const demo = useSession((s) => s.status === 'demo');
  const wallet = useWallet();
  const feed = useFeed('all', 30);
  const notices = useNotifications();
  const w = wallet.data;
  const title = greeting(demo);

  const refresh = async () => {
    refreshMoney();
    await Promise.all([wallet.refetch(), feed.refetch(), notices.refetch()]);
  };

  if (!w) {
    return (
      <TabScroll title={title} onRefresh={refresh}>
        <Stack.Screen options={{ title }} />
        {wallet.isError ? (
          <EmptyState icon="offline" title="Не удалось загрузить данные" text={errorText(wallet.error)}>
            <GlassButton title="Повторить" variant="secondary" onPress={() => void wallet.refetch()} />
          </EmptyState>
        ) : (
          <View style={styles.skeletons}>
            <Skeleton height={212} rounded={20} />
            <View style={styles.tiles}>
              <Skeleton height={128} rounded={radius.card} style={styles.flex} />
              <Skeleton height={128} rounded={radius.card} style={styles.flex} />
            </View>
            <Skeleton height={86} rounded={radius.tile} />
            <Skeleton height={140} rounded={radius.tile} />
          </View>
        )}
      </TabScroll>
    );
  }

  const expiring = w.bonusExpiring && !w.bonusHidden
    ? `${bonus(w.bonusExpiring.amount)} ${plural(w.bonusExpiring.amount, 'сгорит', 'сгорят', 'сгорят')} ${inDays(w.bonusExpiring.date)}`
    : null;
  const feedPage = feed.data?.pages[0];
  const days = groupTimeline(buildTimeline(
    feedPage?.items ?? [], notices.data?.pages[0]?.items ?? [], !feedPage?.nextCursor, TIMELINE_LIMIT,
  ));

  return (
    <TabScroll title={title} subtitle={w.club.name} onRefresh={refresh}>
      <Stack.Screen options={{ title }} />

      <Animated.View entering={FadeInDown.duration(380)}>
        <ClubCard
          data={{
            club: w.club.name,
            nickname: w.profile.nickname,
            tierLabel: w.tier.label,
            bonus: w.bonus,
            bonusHidden: w.bonusHidden,
            expiring,
          }}
          onPress={() => router.push('/bonus-rules')}
        />
      </Animated.View>

      {w.registration === 'pending' ? <RegistrationPending /> : null}
      <View style={styles.tiles}>
        <DepositTile wallet={w} />
        <SecondTile wallet={w} />
      </View>
      {w.visitProgress.tier === 'newbie' && w.visitProgress.remaining >= 0 ? <ResidentProgress wallet={w} /> : null}
      <LiveBanner />

      <View style={styles.section}>
        <SectionHeader title="Лента" action="Вся история" onAction={() => router.navigate('/history')} />
        {feed.isLoading ? (
          <View style={styles.skeletons}>
            <Skeleton height={86} rounded={radius.tile} />
            <Skeleton height={124} rounded={radius.tile} />
          </View>
        ) : feed.isError ? (
          <EmptyState icon="offline" title="Лента не загрузилась" text={errorText(feed.error)}>
            <GlassButton title="Повторить" variant="secondary" onPress={() => void feed.refetch()} />
          </EmptyState>
        ) : days.length === 0 ? (
          <EmptyState icon="receipt" title="Пока пусто" text="Здесь появятся вечера в клубе, оплаты, бонусы и новости клуба" />
        ) : days.map((d) => <TimelineDayBlock key={d.key} day={d} />)}
      </View>
    </TabScroll>
  );
}

/** Плитка «Депозит»: баланс и пополнение. */
function DepositTile({ wallet }: { wallet: Wallet }) {
  const router = useRouter();
  const theme = useCardTheme();
  const active = wallet.deposit > 0;
  return (
    <Surface style={styles.tile}>
      <Text style={styles.tileLabel}>Депозит</Text>
      <RollingNumber value={wallet.deposit} format={(n) => money(n)}
        style={[styles.tileValue, { color: active ? colors.text : colors.textMuted }]} />
      <View style={styles.tileFoot}>
        <Text style={[styles.tileHint, styles.flex]} numberOfLines={2}>
          {wallet.pay.online ? 'Пополнить через СБП' : 'Пополнить на кассе клуба'}
        </Text>
        {wallet.pay.online ? (
          <GlassIconButton icon="add" label="Пополнить депозит" size={38} color={theme.onAccent} tint={alpha(theme.accent, 0.85)}
            onPress={() => router.push({ pathname: '/pay', params: { purpose: 'deposit' } })} />
        ) : null}
      </View>
    </Surface>
  );
}

interface Owed { key: string; title: string; hint: string; amount: number; color: string; params: Record<string, string> }

function owedFor(w: Wallet): Owed[] {
  const list: Owed[] = [];
  if (w.debt > 0) list.push({ key: 'debt', title: 'Долг', hint: 'Погасить онлайн', amount: w.debt, color: colors.red, params: { purpose: 'debt' } });
  for (const c of w.collections) {
    if (c.excluded || c.topUp <= 0) continue;
    const kind = c.kind === 'recurring' ? c.period.label : c.isMandatory ? 'Разовый сбор' : 'Добровольный сбор';
    list.push({ key: c.id, title: c.name, hint: kind, amount: c.topUp, color: colors.amber, params: { purpose: 'fund', collectionId: c.id } });
  }
  return list;
}

/** Вторая плитка: что оплатить, а если всё оплачено — игровые вечера. */
function SecondTile({ wallet }: { wallet: Wallet }) {
  const router = useRouter();
  const owed = owedFor(wallet);
  const first = owed[0];
  if (!first) return <EveningsTile />;
  const total = owed.reduce((s, o) => s + o.amount, 0);
  const many = owed.length > 1;
  const label = many ? `К оплате · ${owed.length}` : first.title;
  return (
    <Surface style={[styles.tile, { borderColor: `${first.color}4d`, backgroundColor: `${first.color}14` }]}>
      <Text style={styles.tileLabel} numberOfLines={1}>{label}</Text>
      <Text style={[styles.tileValue, { color: first.color }]} numberOfLines={1} adjustsFontSizeToFit>{money(total)}</Text>
      <View style={styles.tileFoot}>
        <Text style={[styles.tileHint, styles.flex]} numberOfLines={2}>
          {wallet.pay.online ? (many ? owed.map((o) => o.title).join(', ') : first.hint) : 'Оплатить на кассе клуба'}
        </Text>
        {wallet.pay.online ? (
          <GlassIconButton icon="chevron" label={`Оплатить: ${label}, ${money(total)}`} size={38} color={first.color}
            tint={`${first.color}33`} onPress={() => router.push({ pathname: '/pay', params: first.params })} />
        ) : null}
      </View>
    </Surface>
  );
}

function EveningsTile() {
  const router = useRouter();
  const theme = useCardTheme();
  const { data } = useEvenings();
  const s = data ? summarize(data) : null;
  return (
    <Tap onPress={() => router.push('/evenings')} scaleTo={0.97} style={styles.flex} accessibilityRole="button"
      accessibilityLabel={s ? `Игровые вечера: ${s.games}` : 'Игровые вечера'}>
      <Surface style={[styles.tile, styles.tileFill]}>
        <Text style={styles.tileLabel}>Игровые вечера</Text>
        <Text style={[styles.tileValue, { color: theme.soft }]}>{s ? s.games : '—'}</Text>
        <View style={styles.tileFoot}>
          <Text style={[styles.tileHint, styles.flex]} numberOfLines={2}>
            {s?.thisMonth ? `+${s.thisMonth} в этом месяце` : s?.games ? `${gamesWord(s.games)} в клубе` : 'Статистика игр'}
          </Text>
          <Icon name="chevron" size={13} color={colors.textMuted} weight="bold" />
        </View>
      </Surface>
    </Tap>
  );
}

/** Идёт трансляция клуба — плашка; эфира нет — плашки нет. */
function LiveBanner() {
  const router = useRouter();
  const live = useStream().data?.live;
  if (!live) return null;
  return (
    <Tap onPress={() => router.push('/stream')} scaleTo={0.98} accessibilityRole="button"
      accessibilityLabel={`Сейчас в эфире: ${live.title}. Смотреть`} style={styles.block}>
      <Surface tone={colors.red} style={[styles.card, styles.row]}>
        <IconTile name="live" color={colors.red} />
        <View style={styles.flex}>
          <LiveBadge />
          <Text style={[type.headline, styles.liveTitle]} numberOfLines={2}>{live.title}</Text>
        </View>
        <Icon name="chevron" size={14} color={colors.textMuted} weight="bold" />
      </Surface>
    </Tap>
  );
}

/** Регистрация ждёт подтверждения клуба: до него без бонусов и оплаты в приложении (кнопки скрыты — pay.online). */
function RegistrationPending() {
  return (
    <Surface tone={colors.amber} style={[styles.card, styles.block]}>
      <View style={styles.row}>
        <IconTile name="pending" color={colors.amber} />
        <View style={styles.flex}>
          <Text style={type.headline}>Регистрация на проверке</Text>
          <Text style={[type.caption, styles.promptText]}>
            Администратор клуба скоро её подтвердит. После этого начнут начисляться бонусы и откроется оплата в приложении.
          </Text>
        </View>
      </View>
    </Surface>
  );
}

function ResidentProgress({ wallet }: { wallet: Wallet }) {
  const theme = useCardTheme();
  const vp = wallet.visitProgress;
  const pct = Math.min(1, vp.visits / Math.max(1, vp.threshold));
  return (
    <Surface style={[styles.card, styles.block]}>
      <View style={styles.row}>
        <IconTile name="trophy" color={theme.soft} />
        <Text style={[type.headline, styles.flex]}>До статуса «Резидент»</Text>
        <Text style={[styles.progressCount, { color: theme.soft }]}>{vp.visits}/{vp.threshold}</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, {
          width: `${pct * 100}%`, experimental_backgroundImage: `linear-gradient(90deg, ${theme.accent}, ${theme.accent2})`,
        }]} />
      </View>
      <Text style={[type.caption, styles.note]}>
        {vp.remaining > 0
          ? `Ещё ${vp.remaining} ${plural(vp.remaining, 'посещение', 'посещения', 'посещений')} — и вы Резидент: шесть карт на выбор`
          : 'Порог достигнут — статус повысится после следующего визита'}
      </Text>
    </Surface>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  skeletons: { gap: space.lg },
  tiles: { flexDirection: 'row', gap: space.md, marginTop: space.lg },
  tile: { flex: 1, borderRadius: radius.card, padding: space.lg, gap: 6 },
  tileFill: { flex: 1 },
  tileLabel: { color: colors.textSecondary, fontSize: 12.5, fontWeight: '700' },
  tileValue: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
  tileFoot: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 'auto', minHeight: 38 },
  tileHint: { color: colors.textMuted, fontSize: 12, lineHeight: 15 },
  section: { marginTop: space.xxl + space.xs },
  card: { borderRadius: radius.tile, padding: space.lg },
  block: { marginTop: space.lg },
  note: { marginTop: space.sm },
  progressCount: { fontWeight: '800', fontSize: 14, fontVariant: ['tabular-nums'] },
  track: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden', marginTop: space.md },
  fill: { height: '100%', borderRadius: 4 },
  promptText: { marginTop: 2 },
  liveTitle: { marginTop: space.xs },
});
