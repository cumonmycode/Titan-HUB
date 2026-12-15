import { QueryClientProvider } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useEffectEvent, useRef } from 'react';
import { AppState, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { sheetOptions } from '@/components/sheet';
import { UpdateGate } from '@/components/update-gate';
import { api } from '@/lib/api';
import { backdropFor, useCardStyle, useCardTheme } from '@/lib/card-style';
import { useClub } from '@/lib/club';
import { openFromNotificationData, registerForPush, setBadge } from '@/lib/push';
import { queryClient, refreshMoney, useWallet } from '@/lib/queries';
import { tokenRefreshDue, useSession } from '@/lib/session';
import { useUpgradeOffer } from '@/lib/upgrade-offer';
import { colors, IS_IOS } from '@/lib/theme';

void SplashScreen.preventAutoHideAsync();
void SystemUI.setBackgroundColorAsync(colors.background);

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="light" />
          <UpdateGate>
            <Root />
          </UpdateGate>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Root() {
  const status = useSession((s) => s.status);
  const restore = useSession((s) => s.restore);
  const inside = status === 'signedIn' || status === 'demo';
  const theme = useCardTheme();
  const backdrop = backdropFor(theme);

  useEffect(() => {
    // Сначала клуб клиента (его сервер), затем сессия — первые запросы уйдут куда нужно.
    void useClub.getState().restore().finally(() => void restore());
    void useCardStyle.getState().load();
  }, [restore]);

  useEffect(() => {
    if (status !== 'loading') void SplashScreen.hideAsync();
  }, [status]);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(theme.bg);
  }, [theme.bg]);

  return (
    <>
      {status === 'signedIn' ? <SignedInEffects /> : null}
      {inside ? <NotificationRouting /> : null}
      {inside ? <TierSync /> : null}
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: backdrop,
          animation: IS_IOS ? 'default' : 'fade_from_bottom',
        }}
      >
        <Stack.Protected guard={inside}>
          <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
          <Stack.Screen name="pay" options={sheetOptions([1], theme)} />
          <Stack.Screen name="check/[id]" options={sheetOptions([0.8, 1], theme)} />
          <Stack.Screen name="news/[id]" options={sheetOptions([0.7, 1], theme)} />
          <Stack.Screen name="operation/[id]" options={sheetOptions('fitToContents', theme)} />
          <Stack.Screen name="profile-edit" options={sheetOptions('fitToContents', theme)} />
          <Stack.Screen name="bonus-rules" options={sheetOptions('fitToContents', theme)} />
          <Stack.Screen name="card-style" options={sheetOptions([1], theme)} />
          <Stack.Screen name="app-icon" options={sheetOptions('fitToContents', theme)} />
          <Stack.Screen name="evenings" options={sheetOptions([0.75, 1], theme)} />
          <Stack.Screen name="stream" options={sheetOptions('fitToContents', theme)} />
          <Stack.Screen name="hub-id-upgrade" options={{ presentation: 'fullScreenModal', contentStyle: { backgroundColor: '#07050C' } }} />
          <Stack.Screen name="tablet-login" options={{ presentation: 'fullScreenModal', contentStyle: { backgroundColor: '#07050C' } }} />
        </Stack.Protected>
        <Stack.Protected guard={!inside}>
          <Stack.Screen name="login" options={{ animation: 'fade' }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}

/** Фоновые обязанности вошедшего клиента: push, бейдж, свежесть данных, продление сессии. */
function SignedInEffects() {
  useUpgradeOffer();
  const { data: wallet } = useWallet();
  const unread = wallet?.unreadNotifications;

  // Разрешение уже выдано — молча перерегистрируем токен (он мог смениться).
  useEffect(() => {
    void registerForPush(false);
  }, []);

  useEffect(() => {
    if (unread != null) void setBadge(unread);
  }, [unread]);

  const onForeground = useEffectEvent(async () => {
    refreshMoney();
    if (await tokenRefreshDue()) {
      try {
        const { token } = await api.post<{ token: string }>('/resident/session/refresh');
        await useSession.getState().replaceToken(token);
      } catch { /* продлим в следующий раз */ }
    }
  });

  useEffect(() => {
    void onForeground();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void onForeground();
    });
    return () => sub.remove();
  }, []);

  // Пришёл push при открытом приложении — баланс/лента уже изменились на сервере.
  useEffect(() => {
    const sub = Notifications.addNotificationReceivedListener(() => refreshMoney());
    return () => sub.remove();
  }, []);

  return null;
}

/** Статус клиента задаёт карту и цвета приложения — запоминаем его на телефоне. */
function TierSync() {
  const tier = useWallet().data?.tier.key;
  useEffect(() => {
    if (tier) useCardStyle.getState().setTier(tier);
  }, [tier]);
  return null;
}

/** Нажатие на уведомление (в том числе холодный старт) → нужный экран. */
function NotificationRouting() {
  const last = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!last || last.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const id = last.notification.request.identifier;
    if (handled.current === id) return;
    handled.current = id;
    // Даём навигатору смонтироваться после входа/холодного старта.
    const t = setTimeout(() => {
      openFromNotificationData(last.notification.request.content.data as Record<string, unknown>);
      void Notifications.clearLastNotificationResponseAsync();
    }, 350);
    return () => clearTimeout(t);
  }, [last]);

  return null;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
});
