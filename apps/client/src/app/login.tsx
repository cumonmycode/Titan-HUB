// Вход в My HUB по номеру телефона с подтверждением в Telegram-боте клуба
// (Tai, @tigran_ai_bot). Как в Telegram: знакомство → разрешения (уведомления и камера,
// только если ещё не спрашивали) → номер → (анкета нового клиента) → подтверждение
// в боте. Входить нужно один раз — дальше приложение само продлевает сессию.
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { ConfirmStep, type ConfirmState } from '@/components/login/confirm-step';
import { CAMERA_PERMISSION, IntroStep, NOTIFICATIONS_PERMISSION, PermissionStep } from '@/components/login/onboarding-steps';
import { HubIdStep } from '@/components/login/hub-id-step';
import { HubScreen } from '@/components/hub-id/layout';
import { HubSuccess, TelegramWait, type TelegramPhase } from '@/components/hub-id/telegram-wait';
import { usePoll } from '@/components/hub-id/use-poll';
import { MyHubHero } from '@/components/login/my-hub-hero';
import { PhoneStep } from '@/components/login/phone-step';
import { RegisterStep, type RegistrationDraft } from '@/components/login/register-step';
import { api, errorText } from '@/lib/api';
import { useClub, type AppClub } from '@/lib/club';
import { resetDemo } from '@/lib/demo';
import { displayPhone, inputToBirthday, isFullNationalPhone } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import {
  createHubIdPasskey, hubIdExchange, hubIdHasPasskey, hubIdLogin, hubIdOutcome, hubIdPasskeyLogin, hubIdPoll, hubIdTelegramStart,
  type HubIdTicket,
} from '@/lib/hub-id';
import { PasskeyOfferStep } from '@/components/login/passkey-offer-step';
import { HubPasskey, isPasskeyCancel } from '../../modules/hub-passkey';
import {
  clearPending, loadPending, loginStatus, openTelegram, type PendingLogin, savePending, startLogin, uploadRegistrationPhoto,
} from '@/lib/login-flow';
import { pickSquarePhoto } from '@/lib/photo';
import { pushPermission, registerForPush } from '@/lib/push';
import { useSession } from '@/lib/session';
import type { LoginStart } from '@/lib/types';

type Step = 'restoring' | 'intro' | 'notifications' | 'camera' | 'phone' | 'hubid' | 'tg' | 'register' | 'confirm' | 'passkey' | 'success';

interface TgLogin { ticket: HubIdTicket; expiresAt: number; phase: TelegramPhase }
/** Самолётик успевает улететь, прежде чем откроется Telegram. */
const FLIGHT_MS = 450;

const POLL_MS = 2000;
const EMPTY_DRAFT: RegistrationDraft = { nickname: '', fullName: '', birthday: '', photoUri: null };

/** Камеру ещё не спрашивали (системный запрос показывается один раз). */
async function cameraUndetermined(): Promise<boolean> {
  const p = await ImagePicker.getCameraPermissionsAsync().catch(() => null);
  return !!p && !p.granted && p.canAskAgain && p.status === ImagePicker.PermissionStatus.UNDETERMINED;
}

/** Следующий экран: разрешения, которые ещё не спрашивали, затем номер телефона. */
async function nextAfter(step: 'intro' | 'notifications'): Promise<Step> {
  if (step === 'intro' && (await pushPermission().catch(() => 'denied')) === 'undetermined') return 'notifications';
  if (await cameraUndetermined()) return 'camera';
  return 'phone';
}

/** Проверка анкеты до отправки; null — всё заполнено. Через HUB ID фото не обязательно. */
function draftError(draft: RegistrationDraft, viaHubId: boolean): string | null {
  if (!draft.photoUri && !viaHubId) return 'Добавьте фото';
  if (draft.nickname.trim().length < 2) return 'Придумайте никнейм — от 2 символов';
  if (draft.fullName.trim().length < 2) return 'Введите имя';
  const birthday = inputToBirthday(draft.birthday);
  if (!birthday || birthday === 'invalid') return 'День рождения — в формате ДД.ММ.ГГГГ';
  return null;
}

export default function LoginScreen() {
  const signIn = useSession((s) => s.signIn);
  const enterDemo = useSession((s) => s.enterDemo);
  const [step, setStep] = useState<Step>('restoring');
  const [digits, setDigits] = useState('');
  const [draft, setDraft] = useState<RegistrationDraft>(EMPTY_DRAFT);
  const [pending, setPending] = useState<PendingLogin | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState>('waiting');
  const [botOpened, setBotOpened] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const polling = useRef(false);
  const [password, setPassword] = useState('');
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [tg, setTg] = useState<TgLogin | null>(null);
  const [tgBusy, setTgBusy] = useState(false);
  // Вход удался — показываем «Привет!» и входим, когда полоса дойдёт до конца.
  const [entered, setEntered] = useState<{ token: string } | null>(null);
  /** Сессия HUB ID для «Входить по лицу» сразу после входа без ключа. */
  const [offerToken, setOfferToken] = useState<string | null>(null);
  const [keyBusy, setKeyBusy] = useState(false);
  // Вход в HUB ID прошёл, но профиля в клубе нет — анкета отправится с этим токеном.
  const [hubIdToken, setHubIdToken] = useState<string | null>(null);
  // Клубы MafHUB для анкеты: регистрация уходит на сервер выбранного клуба.
  const [clubs, setClubs] = useState<AppClub[]>([]);
  const clubHost = useClub((s) => s.host);
  const chooseClub = useClub((s) => s.choose);

  useEffect(() => {
    if (step !== 'register' || clubs.length > 0) return;
    void api.get<{ clubs: AppClub[] }>('/auth/hub-id/clubs', { auth: false })
      .then((r) => setClubs(Array.isArray(r.clubs) ? r.clubs : []))
      .catch(() => {});
  }, [step, clubs.length]);

  // Выбранный клуб — тот, на чей сервер сейчас идут запросы (по умолчанию основной, первый в списке).
  const selectedHost = clubs.find((c) => c.host === clubHost)?.host ?? clubs[0]?.host ?? null;

  // Вход не закончен (система выгрузила приложение, пока клиент был в Telegram) — продолжаем.
  useEffect(() => {
    void loadPending().then((saved) => {
      if (!saved) { setStep('intro'); return; }
      setPending(saved);
      setDigits(saved.phone.replace(/\D/g, '').slice(-10));
      setBotOpened(true);
      setStep('confirm');
    });
  }, []);

  const go = (next: Step) => { setError(null); setStep(next); };
  const failWith = (text: string) => { setError(text); setShakeKey((k) => k + 1); };
  const succeed = (token: string) => { setEntered({ token }); go('success'); };

  async function allowNotifications() {
    setBusy(true);
    await registerForPush(true).catch(() => null);
    setBusy(false);
    go(await nextAfter('notifications'));
  }

  async function allowCamera() {
    setBusy(true);
    await ImagePicker.requestCameraPermissionsAsync().catch(() => null);
    setBusy(false);
    go('phone');
  }

  async function toConfirm(r: Extract<LoginStart, { status: 'pending' }>) {
    const next: PendingLogin = {
      ticket: r.ticket, deepLink: r.deepLink, botUsername: r.botUsername, mode: r.mode, phone: displayPhone(digits), expiresAt: r.expiresAt,
    };
    await savePending(next);
    setPending(next);
    setConfirmState('waiting');
    setBotOpened(false);
    setNote(null);
    go('confirm');
  }

  async function submitPhone() {
    if (!isFullNationalPhone(digits)) { failWith('Введите номер полностью'); return; }
    setBusy(true);
    setError(null);
    try {
      const r = await startLogin(`+7${digits}`);
      if (r.status === 'register') go('register');
      else await toConfirm(r);
    } catch (e) {
      failWith(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function startTelegram() {
    if (tgBusy || busy) return;
    setTgBusy(true);
    setError(null);
    setLinkUrl(null);
    try {
      const [ticket] = await Promise.all([hubIdTelegramStart(), new Promise((r) => setTimeout(r, FLIGHT_MS))]);
      setTg({ ticket, expiresAt: Date.parse(ticket.expiresAt), phase: 'waiting' });
      go('tg');
      await Linking.openURL(ticket.botUrl);
    } catch (e) {
      failWith(errorText(e));
    } finally {
      setTgBusy(false);
    }
  }

  /** Сессия HUB ID → токен приложения клуба; без профиля — анкета, без связи — ссылка на бота. */
  async function enterHubId(accessToken: string, back: Step, offerPasskey = true) {
    try {
      const r = await hubIdExchange(accessToken);
      const needsKey = offerPasskey && HubPasskey.available && !(await hubIdHasPasskey(accessToken).catch(() => true));
      if (needsKey) {
        setEntered({ token: r.token });
        setOfferToken(accessToken);
        go('passkey');
        return;
      }
      succeed(r.token);
    } catch (e) {
      const outcome = hubIdOutcome(e);
      if (outcome?.code === 'no_profile') { setHubIdToken(accessToken); go('register'); return; }
      if (outcome?.code === 'needs_link') setLinkUrl(outcome.botUrl);
      go(back);
      failWith(errorText(e));
    }
  }

  usePoll(step === 'tg' && tg?.phase === 'waiting', async () => {
    if (!tg) return;
    const r = await hubIdPoll(tg.ticket);
    if (r.status === 'confirmed') { setTg(null); await enterHubId(r.session.accessToken, 'phone'); return; }
    if (r.status === 'rejected') setTg({ ...tg, phase: 'rejected' });
    else if (r.status !== 'pending') setTg({ ...tg, phase: 'expired' });
  });

  async function loginWithPasskey() {
    if (keyBusy || busy) return;
    setKeyBusy(true);
    setError(null);
    setLinkUrl(null);
    try {
      const session = await hubIdPasskeyLogin();
      await enterHubId(session.accessToken, 'phone', false);
    } catch (e) {
      if (!isPasskeyCancel(e)) failWith(errorText(e));
    } finally {
      setKeyBusy(false);
    }
  }

  async function createPasskey() {
    if (!offerToken || keyBusy) return;
    setKeyBusy(true);
    setError(null);
    try {
      await createHubIdPasskey(offerToken);
      setOfferToken(null);
      go('success');
    } catch (e) {
      if (!isPasskeyCancel(e)) setError(errorText(e));
    } finally {
      setKeyBusy(false);
    }
  }

  async function submitHubId() {
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    setLinkUrl(null);
    try {
      const session = await hubIdLogin(`+7${digits}`, password);
      await enterHubId(session.accessToken, 'hubid');
    } catch (e) {
      failWith(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function submitRegistration() {
    const invalid = draftError(draft, !!hubIdToken);
    if (invalid) { haptic.warning(); setError(invalid); return; }
    setBusy(true);
    setError(null);
    if (hubIdToken) {
      try {
        const r = await hubIdExchange(hubIdToken, {
          nickname: draft.nickname.trim(),
          fullName: draft.fullName.trim(),
          birthday: inputToBirthday(draft.birthday) as string,
        });
        succeed(r.token);
      } catch (e) {
        haptic.error();
        setError(errorText(e));
      } finally {
        setBusy(false);
      }
      return;
    }
    try {
      const r = await startLogin(`+7${digits}`, {
        nickname: draft.nickname.trim(),
        fullName: draft.fullName.trim(),
        birthday: inputToBirthday(draft.birthday) as string,
      });
      if (r.status === 'register') throw new Error('Не удалось начать регистрацию. Попробуйте ещё раз.');
      // Номер могли успеть добавить в клуб — тогда это обычный вход, анкета не нужна.
      if (r.mode === 'register' && draft.photoUri) await uploadRegistrationPhoto(r.ticket, draft.photoUri);
      await toConfirm(r);
    } catch (e) {
      haptic.error();
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function pickPhoto() {
    const asset = await pickSquarePhoto();
    if (asset) setDraft((d) => ({ ...d, photoUri: asset.uri }));
  }

  function openBot() {
    if (!pending) return;
    setBotOpened(true);
    void openTelegram(pending.deepLink);
  }

  function leaveConfirm(next: 'phone' | 'register') {
    void clearPending();
    setPending(null);
    go(next);
  }

  // После отказа (например, «никнейм занят») — обратно к анкете, если она заполнялась.
  const restart = () => leaveConfirm(pending?.mode === 'register' && draft.nickname ? 'register' : 'phone');

  const poll = useEffectEvent(async () => {
    if (step !== 'confirm' || confirmState !== 'waiting' || !pending || polling.current) return;
    polling.current = true;
    try {
      const r = await loginStatus(pending.ticket);
      if (r.status === 'ok') {
        await clearPending();
        succeed(r.token);
      } else if (r.status === 'rejected') {
        haptic.warning();
        await clearPending();
        setNote(r.note);
        setConfirmState('rejected');
      } else if (r.status === 'expired') {
        await clearPending();
        setConfirmState('expired');
      } else if (r.opened) {
        setBotOpened(true);
      }
    } catch { /* сеть моргнула — повторим на следующем тике */ } finally {
      polling.current = false;
    }
  });

  useEffect(() => {
    if (step !== 'confirm' || confirmState !== 'waiting') return;
    const timer = setInterval(() => void poll(), POLL_MS);
    // Вернулись из Telegram (кнопкой «Открыть приложение» или вручную) — проверяем сразу.
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void poll(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [step, confirmState]);

  let content = null;
  if (step === 'intro') {
    content = <IntroStep onStart={() => void nextAfter('intro').then(go)} onDemo={() => { resetDemo(); enterDemo(); }} />;
  } else if (step === 'notifications') {
    content = (
      <PermissionStep info={NOTIFICATIONS_PERMISSION} busy={busy} onContinue={() => void allowNotifications()} />
    );
  } else if (step === 'camera') {
    content = <PermissionStep info={CAMERA_PERMISSION} busy={busy} onContinue={() => void allowCamera()} />;
  } else if (step === 'phone') {
    content = (
      <PhoneStep digits={digits} onChangeDigits={(d) => { setDigits(d); setError(null); }}
        busy={busy ? 'phone' : tgBusy ? 'telegram' : keyBusy ? 'passkey' : null} error={error} linkUrl={linkUrl} shakeKey={shakeKey}
        onSubmit={() => void submitPhone()} onBack={() => go('intro')} onTelegram={() => void startTelegram()}
        onPasskey={HubPasskey.available ? () => void loginWithPasskey() : undefined}
        onOpenLink={(url) => void Linking.openURL(url)}
        onPassword={() => {
          if (!isFullNationalPhone(digits)) { failWith('Сначала введите номер — пароль HUB ID привязан к нему'); return; }
          setHubIdToken(null); setLinkUrl(null); go('hubid');
        }} />
    );
  } else if (step === 'hubid') {
    content = (
      <HubIdStep digits={digits} password={password} onChangePassword={(p) => { setPassword(p); setError(null); }} busy={busy}
        error={error} linkUrl={linkUrl} shakeKey={shakeKey} onSubmit={() => void submitHubId()} onBack={() => go('phone')} />
    );
  } else if (step === 'tg' && tg) {
    content = (
      <HubScreen hero={<MyHubHero />} stepKey="tg">
        <TelegramWait phase={tg.phase} opened expiresAt={tg.expiresAt}
          hint="Нажмите «Да, это я» у Tai и вернитесь в приложение."
          onOpen={() => void Linking.openURL(tg.ticket.botUrl)}
          onRetry={() => { setTg(null); go('phone'); void startTelegram(); }}
          onCancel={() => { setTg(null); go('phone'); }} />
      </HubScreen>
    );
  } else if (step === 'passkey' && entered) {
    content = (
      <PasskeyOfferStep busy={keyBusy} error={error} onCreate={() => void createPasskey()}
        onSkip={() => { setOfferToken(null); go('success'); }} />
    );
  } else if (step === 'success' && entered) {
    content = (
      <HubScreen hero={<MyHubHero />} stepKey="success">
        <HubSuccess product="My HUB" onDone={() => void signIn(entered.token)} />
      </HubScreen>
    );
  } else if (step === 'register') {
    content = (
      <RegisterStep draft={draft} onChange={(d) => { setDraft(d); setError(null); }} onPickPhoto={() => void pickPhoto()}
        busy={busy} error={error} onSubmit={() => void submitRegistration()} onBack={() => go(hubIdToken ? 'hubid' : 'phone')}
        clubs={clubs} clubHost={selectedHost} onClub={(club) => { setError(null); void chooseClub(club.host); }} />
    );
  } else if (step === 'confirm' && pending) {
    content = (
      <ConfirmStep pending={pending} state={confirmState} waiting={botOpened} note={note}
        onOpenBot={openBot} onRestart={restart} onChangePhone={() => leaveConfirm('phone')} />
    );
  }

  // Фон — фирменные пятна стека (backdrop в contentStyle), своего фона у экрана нет.
  return (
    <Animated.View key={step} entering={FadeIn.duration(220)} style={styles.screen}>
      {content}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});
