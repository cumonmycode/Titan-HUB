// «Профиль»: карточка клиента (фото, ник, статус и клуб, игровые вечера), оформление
// (карта и цвета, значок), личные данные, уведомления, клуб, выход. Данные здесь только
// читаются: правка — кнопкой «Изменить» в шапке (на Android — справа от заголовка).
// Бонусная программа живёт на главной (нажатие на карту), здесь её нет.
import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Stack, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, StyleSheet, Text, View } from 'react-native';

import { gamesWord, ShareBar } from '@/components/evenings';
import { Glass, GlassButton } from '@/components/glass';
import { Icon } from '@/components/icon';
import { ListRow, ListSection, ToggleRow } from '@/components/list';
import { TabScroll } from '@/components/screen';
import { Tap } from '@/components/tap';
import { Avatar, Skeleton, Surface } from '@/components/ui';
import { api, API_URL, errorText } from '@/lib/api';
import { appIconsSupported, appIconTitle, useAppIcon } from '@/lib/app-icon';
import { alpha, type CardTheme, useCardTheme } from '@/lib/card-style';
import { EVENING_COLORS, summarize } from '@/lib/evenings';
import { calendarDate, longDate } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { CLUB_BOT } from '@/lib/links';
import { photoFile, pickSquarePhoto } from '@/lib/photo';
import { pushPermission, registerForPush, unregisterPush } from '@/lib/push';
import { keys, useEvenings, useUpdatePrefs, useWallet } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { colors, IS_IOS, radius, space, type } from '@/lib/theme';
import type { Wallet } from '@/lib/types';

export default function ProfileScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const wallet = useWallet();
  const w = wallet.data;
  const theme = useCardTheme();
  const appIcon = useAppIcon((st) => st.current);
  const demo = useSession((s) => s.status === 'demo');
  const signOut = useSession((s) => s.signOut);
  const prefs = useUpdatePrefs();
  const [uploading, setUploading] = useState(false);
  const edit = () => router.push('/profile-edit');

  async function changePhoto() {
    if (demo) { Alert.alert('Демо-режим', 'Сменить фото можно после входа.'); return; }
    const asset = await pickSquarePhoto();
    if (!asset) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', photoFile(asset.uri));
      const up = await api.post<{ url: string }>('/upload/image', form, { timeoutMs: 45_000 });
      await api.patch('/auth/me', { photoUrl: up.url });
      await qc.invalidateQueries({ queryKey: keys.wallet });
      haptic.success();
    } catch (e) {
      haptic.error();
      Alert.alert('Не удалось обновить фото', errorText(e));
    } finally {
      setUploading(false);
    }
  }

  async function togglePush(on: boolean) {
    if (on) {
      const perm = await pushPermission();
      if (perm === 'denied') {
        Alert.alert('Уведомления выключены в системе', 'Разрешите уведомления для My HUB в настройках телефона.', [
          { text: 'Отмена', style: 'cancel' },
          { text: 'Открыть настройки', onPress: () => void Linking.openSettings() },
        ]);
        return;
      }
      await registerForPush(true);
    }
    prefs.mutate({ push: on });
  }

  function confirmLogout() {
    Alert.alert(demo ? 'Выйти из демо?' : 'Выйти из аккаунта?', demo ? undefined : 'Чтобы войти снова, понадобится подтверждение в Telegram.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Выйти', style: 'destructive', onPress: async () => {
          if (!demo) {
            await unregisterPush();
            await api.post('/auth/logout').catch(() => {});
          }
          qc.clear();
          await signOut();
        },
      },
    ]);
  }

  // Удаление аккаунта приложения (обязательно для приложений с регистрацией): вход на всех
  // устройствах, уведомления и данные приложения; в HUB — пометка, сутки без повторного входа.
  // В демо кнопка та же (её ищет App Review): демо-сервер отвечает «удалено», приложение выходит из демо.
  function confirmDelete() {
    Alert.alert(
      'Удалить аккаунт?',
      'Аккаунт My HUB будет удалён: вход на всех устройствах, уведомления и данные приложения. Войти снова можно будет через 24 часа. Карточка клиента в клубе (бонусы, депозит, история) остаётся у клуба — чтобы удалить и её, обратитесь к администратору.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить', style: 'destructive', onPress: async () => {
            try {
              if (!demo) await unregisterPush();
              await api.post('/resident/account/delete');
              haptic.success();
              qc.clear();
              await signOut();
              Alert.alert('Аккаунт удалён', demo
                ? 'Так работает удаление: в настоящем аккаунте вход по этому номеру снова откроется через 24 часа.'
                : 'Аккаунт My HUB удалён. Войти снова по номеру телефона можно через 24 часа.');
            } catch (e) {
              haptic.error();
              Alert.alert('Аккаунт не удалён', errorText(e));
            }
          },
        },
      ],
    );
  }

  const editAndroid = (
    <Tap onPress={edit} hitSlop={10} accessibilityRole="button" accessibilityLabel="Изменить личные данные">
      <Text style={[styles.editText, { color: theme.soft }]}>Изменить</Text>
    </Tap>
  );

  return (
    <TabScroll title="Профиль" right={w ? editAndroid : undefined} onRefresh={() => wallet.refetch()}>
      {IS_IOS && w ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button onPress={edit} accessibilityLabel="Изменить личные данные">Изменить</Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}

      {!w ? (
        <View style={styles.skeletons}>
          <Skeleton height={230} rounded={radius.card} />
          <Skeleton height={150} rounded={radius.card} />
          <Skeleton height={240} rounded={radius.card} />
        </View>
      ) : (
        <>
          <Hero wallet={w} theme={theme} uploading={uploading} onPhoto={() => void changePhoto()} />

          {demo ? (
            <Surface tone={colors.amber} style={styles.demo}>
              <Icon name="demo" size={18} color={colors.amber} />
              <Text style={styles.demoText}>Демо-режим: данные ненастоящие, оплата проходит понарошку.</Text>
            </Surface>
          ) : null}

          <ListSection title="Личные данные">
            <ListRow icon="person" color={theme.soft} title="Имя" value={w.profile.fullName || 'Не указано'} />
            <ListRow icon="phone" color={colors.green} title="Телефон" value={w.profile.phone || 'Не указан'} />
            <ListRow icon="birthday" color={colors.pink} title="День рождения" value={w.profile.birthday ? longDate(w.profile.birthday) : 'Не указан'} />
            <ListRow icon="telegram" color={colors.telegram} title="Telegram"
              value={w.profile.tgUsername ? `@${w.profile.tgUsername}` : w.profile.telegramLinked ? 'Привязан' : 'Не привязан'} />
          </ListSection>

          <ListSection title="Уведомления">
            <ToggleRow icon="inbox" color={theme.soft} title="Push на телефон" subtitle="Бонусы, депозит, долг и оплаты"
              value={w.prefs.push} onChange={(v) => void togglePush(v)} />
            <ToggleRow icon="telegram" color={colors.telegram} title="Сообщения в Telegram"
              subtitle={w.profile.telegramLinked ? `От бота @${CLUB_BOT}` : 'Telegram не привязан'}
              value={w.prefs.telegram && w.profile.telegramLinked} disabled={!w.profile.telegramLinked}
              onChange={(v) => prefs.mutate({ telegram: v })} />
            <ToggleRow icon="news" color={colors.pink} title="Новости клуба" subtitle="Турниры, события и объявления"
              value={w.prefs.news} onChange={(v) => prefs.mutate({ news: v })} />
            <ToggleRow icon="live" color={colors.red} title="Трансляции" subtitle="Push, когда клуб выходит в эфир"
              value={w.prefs.streams !== false} onChange={(v) => prefs.mutate({ streams: v })} />
          </ListSection>

          <ListSection title={w.club.name}>
            <ListRow icon="live" color={colors.red} title="Трансляции" subtitle="Где смотреть эфиры и донат"
              onPress={() => router.push('/stream')} />
            <ListRow icon="chat" color={colors.telegram} title="Написать в бот клуба" value={`@${CLUB_BOT}`} external
              onPress={() => void Linking.openURL(`https://t.me/${CLUB_BOT}`)} />
            <ListRow icon="document" color={colors.textSecondary} title="Политика конфиденциальности" external
              onPress={() => void WebBrowser.openBrowserAsync(`${API_URL}/privacy`, { toolbarColor: theme.bg, controlsColor: theme.soft })} />
          </ListSection>

          <ListSection title="Оформление">
            <ListRow icon="wallet" color={theme.soft} title="Карта и цвета" value={theme.title}
              onPress={() => router.push('/card-style')} />
            {appIconsSupported ? (
              <ListRow icon="appIcon" color={theme.soft} title="Значок приложения" value={appIconTitle(appIcon)}
                onPress={() => router.push('/app-icon')} />
            ) : null}
          </ListSection>

          <GlassButton title={demo ? 'Выйти из демо' : 'Выйти'} variant="danger" icon="logout" onPress={confirmLogout} style={styles.logout} />
          <GlassButton title="Удалить аккаунт" variant="ghost" size="md" onPress={confirmDelete} style={styles.deleteAccount} />
          <Text style={styles.version}>My HUB {Constants.expoConfig?.version ?? ''}</Text>
        </>
      )}
    </TabScroll>
  );
}

/** Карточка клиента в цветах карты: фото, ник, статус и клуб, игровые вечера. */
function Hero({ wallet: w, theme, uploading, onPhoto }: { wallet: Wallet; theme: CardTheme; uploading: boolean; onPhoto: () => void }) {
  const router = useRouter();
  const { data: evenings } = useEvenings();
  const s = evenings ? summarize(evenings) : null;
  return (
    <Surface style={[styles.hero, {
      borderColor: alpha(theme.accent, 0.35),
      experimental_backgroundImage: `linear-gradient(150deg, ${alpha(theme.accent, 0.3)} 0%, ${alpha(theme.accent2, 0.08)} 70%)`,
    }]}>
      <View style={styles.heroTop}>
        <Tap onPress={onPhoto} scaleTo={0.95} accessibilityRole="button" accessibilityLabel="Сменить фото">
          <Avatar uri={w.profile.photoUrl} name={w.profile.nickname} size={76} ring />
          <Glass interactive tint={alpha(theme.accent, 0.85)} fallback={[styles.photoEditFallback, { backgroundColor: theme.accent }]} style={styles.photoEdit}>
            {uploading ? <ActivityIndicator size="small" color={theme.onAccent} /> : <Icon name="camera" size={14} color={theme.onAccent} />}
          </Glass>
        </Tap>
        <View style={styles.flex}>
          <Text style={styles.name} numberOfLines={1}>{w.profile.nickname}</Text>
          {w.profile.fullName ? <Text style={styles.fullName} numberOfLines={1}>{w.profile.fullName}</Text> : null}
          <View style={styles.badges}>
            <View style={[styles.pill, { backgroundColor: theme.pill, borderColor: theme.pillBorder }]}>
              <Text style={[styles.pillText, { color: theme.pillText }]} numberOfLines={1}>{w.tier.label} · {w.club.name}</Text>
            </View>
          </View>
        </View>
      </View>
      <Text style={styles.since}>В клубе с {calendarDate(w.profile.memberSince)}</Text>

      {s?.games ? (
        <Tap onPress={() => router.push('/evenings')} scaleTo={0.98} accessibilityRole="button"
          accessibilityLabel={`Игровые вечера: ${s.games}. Открыть статистику`} style={styles.evenings}>
          <View style={styles.eveningsHead}>
            <Text style={styles.eveningsCount}>{s.games}</Text>
            <Text style={[type.callout, styles.flex]}>{gamesWord(s.games)} в клубе</Text>
            <Icon name="chevron" size={13} color={colors.textMuted} weight="bold" />
          </View>
          <ShareBar shares={s.shares} height={8} />
          <View style={styles.legend}>
            {s.shares.map((sh) => (
              <View key={sh.key} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: EVENING_COLORS[sh.key] }]} />
                <Text style={type.caption} numberOfLines={1}>{sh.label} · {sh.count}</Text>
              </View>
            ))}
          </View>
        </Tap>
      ) : null}
    </Surface>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  skeletons: { gap: space.lg },
  hero: { borderRadius: radius.card, padding: space.lg, gap: space.md },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  photoEdit: {
    position: 'absolute', right: -2, bottom: -2, width: 28, height: 28, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
  },
  photoEditFallback: { borderWidth: 2, borderColor: colors.background },
  name: { ...StyleSheet.flatten(type.title), fontSize: 24, lineHeight: 29 },
  fullName: { ...StyleSheet.flatten(type.callout), color: colors.textSecondary, marginTop: 1 },
  badges: { flexDirection: 'row', marginTop: space.sm },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, maxWidth: '100%' },
  pillText: { fontSize: 12, fontWeight: '800' },
  since: { ...StyleSheet.flatten(type.caption) },
  evenings: { paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.12)', gap: space.sm },
  eveningsHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  eveningsCount: { color: colors.text, fontSize: 26, fontWeight: '800', fontVariant: ['tabular-nums'] },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: space.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  editText: { fontSize: 16, fontWeight: '600' },
  demo: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.lg, padding: space.md, borderRadius: radius.row },
  demoText: { ...StyleSheet.flatten(type.callout), color: colors.amber, flex: 1 },
  deleteAccount: { marginTop: space.sm },
  logout: { marginTop: space.xxl + space.xs },
  version: { color: colors.textMuted, fontSize: 12, textAlign: 'center', marginTop: space.lg },
});
