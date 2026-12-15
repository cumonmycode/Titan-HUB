import { BlurView } from 'expo-blur';
import * as LocalAuthentication from 'expo-local-authentication';
import { router, useNavigationContainerRef } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View, Platform } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { LockScreen } from '@/components/lock-screen';
import { api } from '@/lib/api';
import { effectiveMode, useDevice } from '@/lib/device';
import { useBanner } from '@/lib/banner';
import { useDialogStore } from '@/lib/dialog';
import { haptic } from '@/lib/haptics';
import { isScreenCaptured, subscribeScreenCapture } from '@/lib/screen-capture';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import type { LoginResponse } from '@/lib/types';

/**
 * Продлить сессию устройства после разблокировки: первый вход был через Tai в
 * Telegram, дальше устройство открывается Face ID или PIN и не теряет вход.
 * 401 — сотрудника уволили или токен отозван: api сам вернёт на экран входа.
 */
async function refreshSession(): Promise<void> {
  try {
    const res = await api.post<LoginResponse>('/auth/hub/refresh');
    await useSession.getState().signIn(res.token, res.user);
  } catch {
    // Нет сети — продлим при следующей разблокировке.
  }
}

/** Через сколько в фоне касса снова просит Face ID или PIN — как 30 минут простоя в вебе. */
const LOCK_AFTER_MS = 30 * 60 * 1000;

/**
 * Шторки и модальные экраны iOS/Android показываются нативно поверх корневого вида —
 * заслонка блокировки их не накрывает (оплата, новый чек, смена оставались видны).
 * При блокировке снимаем их по одной (вложенная шторка над чеком — без потери чека).
 */
const MODAL_PRESENTATIONS = new Set(['modal', 'formSheet', 'pageSheet', 'transparentModal', 'containedModal', 'containedTransparentModal', 'fullScreenModal']);
const DISMISS_STEPS = 6;
const DISMISS_STEP_MS = 150;

function useDismissPresentedWhenLocked(locked: boolean) {
  const navigation = useNavigationContainerRef();
  useEffect(() => {
    if (!locked) return;
    // Диалоги Android (lib/dialog) и баннеры с никами и суммами — тоже не для экрана блокировки.
    useDialogStore.setState({ queue: [] });
    useBanner.getState().hide();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let steps = DISMISS_STEPS;
    const dismissTop = () => {
      const options = navigation.isReady() ? (navigation.getCurrentOptions() as { presentation?: string } | undefined) : undefined;
      if (!options?.presentation || !MODAL_PRESENTATIONS.has(options.presentation) || !router.canDismiss()) return;
      router.dismiss();
      steps -= 1;
      if (steps > 0) timer = setTimeout(dismissTop, DISMISS_STEP_MS);
    };
    dismissTop();
    return () => clearTimeout(timer);
  }, [locked, navigation]);
}

/**
 * Защита сессии:
 * - в переключателе приложений содержимое скрыто размытием (кроме показа экрана: сотрудник
 *   сам показывает кассу, а панель FaceTime поверх приложения иначе закрывала бы её);
 * - при холодном старте и после долгого фона — Face ID, запасной путь — вход по PIN.
 */
export function SessionLock() {
  const token = useSession((s) => s.token);
  const locked = useSession((s) => s.locked);
  const host = useSession((s) => s.club?.host ?? null);
  const faceOn = useDevice((s) => s.biometrics);
  const work = useDevice((s) => effectiveMode(s.mode) === 'work');
  useEffect(() => {
    void useDevice.getState().hydrate(host);
  }, [host]);
  const [obscured, setObscured] = useState(AppState.currentState !== 'active');
  const backgroundAt = useRef<number | null>(null);
  const prompting = useRef(false);
  const autoPrompted = useRef(false);
  useDismissPresentedWhenLocked(locked && !!token);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setObscured(false);
        if (backgroundAt.current && Date.now() - backgroundAt.current > LOCK_AFTER_MS) {
          autoPrompted.current = false;
          useSession.getState().lock();
        }
        backgroundAt.current = null;
      } else {
        // Системный запрос Face ID тоже делает приложение неактивным — его не прячем.
        // Панель FaceTime при показе экрана — тоже: заслонка закрыла бы весь интерфейс.
        const showing = state === 'inactive' && isScreenCaptured();
        if (!prompting.current && !showing) setObscured(true);
        if (state === 'background' && backgroundAt.current === null) backgroundAt.current = Date.now();
      }
    });
    return () => sub.remove();
  }, []);

  // Показ начался, когда приложение уже было неактивно: снимаем заслонку, не дожидаясь касания.
  // Заблокированной кассе она не мешает — Face ID запросим, когда приложение станет активным.
  // Конец показа заслонку не возвращает: системная панель поверх приложения может сбросить
  // этот признак и посреди показа. Заслонка вернётся при уходе в фон.
  useEffect(
    () =>
      subscribeScreenCapture((captured) => {
        if (captured && AppState.currentState === 'inactive' && !useSession.getState().locked) setObscured(false);
      }),
    [],
  );

  // Есть ли вообще Face ID / отпечаток. Без них кнопка «Разблокировать» молча ничего
  // не делала — на Android без настроенного отпечатка касса открывалась только выходом.
  const [biometrics, setBiometrics] = useState<boolean | null>(null);
  useEffect(() => {
    void (async () => {
      const ok = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
      setBiometrics(ok);
    })().catch(() => setBiometrics(false));
  }, []);

  const unlockWithBiometrics = async () => {
    if (prompting.current) return;
    prompting.current = true;
    try {
      const available =
        (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
      if (!available) return;
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Разблокировать MafHUB',
        cancelLabel: 'Отмена',
        fallbackLabel: 'Ввести код телефона',
      });
      if (result.success) {
        haptic.success();
        useSession.getState().unlock();
        void refreshSession();
      }
    } finally {
      prompting.current = false;
    }
  };

  useEffect(() => {
    // Face ID поднимается сам только на личном устройстве и если его не выключили.
    if (locked && !obscured && !autoPrompted.current && faceOn && !work) {
      autoPrompted.current = true;
      void unlockWithBiometrics();
    }
    if (!locked) autoPrompted.current = false;
  }, [locked, obscured, faceOn, work]);

  if (!token || (!locked && !obscured)) return null;

  return (
    <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(220)} style={[StyleSheet.absoluteFill, styles.overlay]}>
      {/* На Android размытие слабее и тинт systemMaterial не применяется — сквозь него
          читаются ники и суммы открытых чеков. Блокировка обязана скрывать кассу, поэтому
          там сплошная подложка вместо стекла. */}
      {Platform.OS === 'ios' ? (
        <BlurView intensity={100} tint="systemMaterial" style={StyleSheet.absoluteFill} />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.scrim]} />
      )}
      {locked && <LockScreen biometrics={biometrics === true} onBiometrics={() => void unlockWithBiometrics()} onUnlocked={() => void refreshSession()} />}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Выше баннера уведомлений (components/notification-banner.tsx, zIndex 1000).
  overlay: { zIndex: 2000 },
  scrim: { backgroundColor: colors.background },
});
