// Вход в MafHUB (доска Apps): шёлк, знак MafHUB, шторка HUB ID.
// Номер и пароль HUB ID, вход через Telegram (бот Tai, 5 шагов доски Telegram)
// и старый вход через Tai — в той же шторке, работает как раньше.
// После входа — обмен на токен кассы клуба; нет PIN — его придумывают на следующем экране.
import * as Device from 'expo-device';
import { useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { GlassButton, PillButton, TextLink } from '@/components/hub-id/buttons';
import { ErrorLine, HubField, useShake } from '@/components/hub-id/field';
import { FloatingLogo, HubScreen, HubTitle, OrDivider } from '@/components/hub-id/layout';
import { HubSuccess, TelegramWait, type TelegramPhase } from '@/components/hub-id/telegram-wait';
import { formatDigits, nationalDigits } from '@/components/hub-id/tokens';
import { usePoll } from '@/components/hub-id/use-poll';
import { api, ApiError } from '@/lib/api';
import { createHubIdPasskey, hubId, hubIdPasskeyLogin, linkBotUrl, type HubIdTicket } from '@/lib/hubId';
import { HubPasskey, isPasskeyCancel } from '../../modules/hub-passkey';
import type { SessionUser } from '@/lib/session';

const LOGO = require('../../assets/images/hub-id/mafhub-logo.png');

export interface Authorized {
  token: string;
  user: SessionUser;
  hasPin: boolean;
}

type LegacyStart = { ticket: string; deepLink: string; expiresAt: string };
type LegacyStatus =
  | { status: 'pending'; opened: boolean }
  | { status: 'ok'; token: string; user: SessionUser; hasPin: boolean }
  | { status: 'rejected'; note?: string | null }
  | { status: 'expired' };

type Mode =
  | { kind: 'form' }
  | { kind: 'tg'; ticket: HubIdTicket; expiresAt: number; phase: TelegramPhase }
  | { kind: 'legacy' }
  | { kind: 'legacyWait'; start: LegacyStart; expiresAt: number; opened: boolean; phase: TelegramPhase; note: string | null }
  | { kind: 'offer'; done: Authorized; accessToken: string }
  | { kind: 'success'; done: Authorized };

interface HubIdLoginProps {
  clubName: string;
  hubIdPage: string;
  onAuthorized: (a: Authorized) => Promise<void>;
  onChangeClub: () => void;
}

const message = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);
/** Самолётик успевает улететь, прежде чем откроется Telegram. */
const FLIGHT_MS = 450;

export function HubIdLogin({ clubName, hubIdPage, onAuthorized, onChangeClub }: HubIdLoginProps) {
  const [mode, setMode] = useState<Mode>({ kind: 'form' });
  const [digits, setDigits] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'password' | 'telegram' | 'legacy' | 'passkey' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const shake = useShake(shakeKey);

  const fail = (e: unknown, fallback: string) => {
    setLinkUrl(e instanceof ApiError ? linkBotUrl(e.data) : null);
    setError(message(e, fallback));
    setShakeKey((k) => k + 1);
  };

  /**
   * Сессия HUB ID → токен кассы клуба, затем экран успеха. Вошли без ключа, а ключа у HUB ID
   * нет — сначала предложить «Входить по лицу».
   */
  const enter = async (accessToken: string, offerPasskey = true) => {
    const entry = await hubId.exchange({ accessToken });
    const done = { token: entry.token, user: entry.user, hasPin: entry.hasPin };
    const needsKey = offerPasskey && HubPasskey.available && !(await hubId.hasPasskey({ accessToken }).catch(() => true));
    setMode(needsKey ? { kind: 'offer', done, accessToken } : { kind: 'success', done });
  };

  const passkey = async () => {
    if (busy) return;
    setBusy('passkey');
    setError(null);
    setLinkUrl(null);
    try {
      const session = await hubIdPasskeyLogin();
      await enter(session.accessToken, false);
    } catch (e) {
      if (!isPasskeyCancel(e)) fail(e, 'Ключ не сработал — войдите по паролю или через Telegram');
    } finally {
      setBusy(null);
    }
  };

  const createKey = async (offer: { done: Authorized; accessToken: string }) => {
    if (busy) return;
    setBusy('passkey');
    setError(null);
    try {
      await createHubIdPasskey({ accessToken: offer.accessToken });
      setMode({ kind: 'success', done: offer.done });
    } catch (e) {
      if (!isPasskeyCancel(e)) setError(message(e, 'Не удалось создать ключ на этом устройстве'));
    } finally {
      setBusy(null);
    }
  };

  const submit = async () => {
    if (busy) return;
    if (digits.length < 10 || !password) {
      setError(digits.length < 10 ? 'Введите номер полностью' : 'Введите пароль HUB ID');
      setShakeKey((k) => k + 1);
      return;
    }
    setBusy('password');
    setError(null);
    setLinkUrl(null);
    try {
      const session = await hubId.login(`+7${digits}`, password);
      await enter(session.accessToken);
    } catch (e) {
      fail(e, 'Не удалось войти');
    } finally {
      setBusy(null);
    }
  };

  const telegram = async () => {
    if (busy) return;
    setBusy('telegram');
    setError(null);
    setLinkUrl(null);
    try {
      const [ticket] = await Promise.all([hubId.telegramStart(), new Promise((r) => setTimeout(r, FLIGHT_MS))]);
      setMode({ kind: 'tg', ticket, expiresAt: Date.parse(ticket.expiresAt), phase: 'waiting' });
      await Linking.openURL(ticket.botUrl);
    } catch (e) {
      setMode({ kind: 'form' });
      fail(e, 'Не удалось открыть Telegram');
    } finally {
      setBusy(null);
    }
  };

  const legacyStart = async () => {
    if (busy) return;
    setBusy('legacy');
    setError(null);
    try {
      const start = await api.post<LegacyStart>('/auth/hub/start', {
        deviceName: Device.deviceName ?? undefined,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
      }, { auth: false });
      setMode({ kind: 'legacyWait', start, expiresAt: Date.parse(start.expiresAt), opened: false, phase: 'waiting', note: null });
      await Linking.openURL(start.deepLink);
    } catch (e) {
      setMode({ kind: 'legacy' });
      fail(e, 'Не удалось открыть Telegram');
    } finally {
      setBusy(null);
    }
  };

  usePoll(mode.kind === 'tg' && mode.phase === 'waiting', async () => {
    if (mode.kind !== 'tg') return;
    try {
      const r = await hubId.poll(mode.ticket);
      if (r.status === 'confirmed') { await enter(r.session.accessToken); return; }
      if (r.status === 'rejected') setMode({ ...mode, phase: 'rejected' });
      else if (r.status !== 'pending') setMode({ ...mode, phase: 'expired' });
    } catch (e) {
      if (!(e instanceof ApiError) || e.status === 0) throw e;
      setMode({ kind: 'form' });
      fail(e, 'Не удалось войти');
    }
  });

  usePoll(mode.kind === 'legacyWait' && mode.phase === 'waiting', async () => {
    if (mode.kind !== 'legacyWait') return;
    const r = await api.get<LegacyStatus>(`/auth/hub/status?ticket=${encodeURIComponent(mode.start.ticket)}`, { auth: false });
    if (r.status === 'ok') setMode({ kind: 'success', done: { token: r.token, user: r.user, hasPin: r.hasPin } });
    else if (r.status === 'rejected') setMode({ ...mode, phase: 'rejected', note: r.note ?? null });
    else if (r.status === 'expired') setMode({ ...mode, phase: 'expired' });
    else if (r.opened && !mode.opened) setMode({ ...mode, opened: true });
  });

  const hero = (
    <>
      <FloatingLogo source={LOGO} size={112} radius={0} glow={false} />
      <HubTitle text="Вход в" accent="MafHUB" sub={clubName} center />
    </>
  );

  if (mode.kind === 'success') {
    return (
      <HubScreen hero={hero} stepKey="success">
        <HubSuccess name={mode.done.user.nickname} product="MafHUB" onDone={() => void onAuthorized(mode.done)} />
      </HubScreen>
    );
  }

  if (mode.kind === 'offer') {
    return (
      <HubScreen hero={hero} stepKey="offer">
        <HubTitle text="Входить" accent="по лицу" size={20} center
          sub="Один ключ для MafHUB, My HUB и MafBoard — без пароля и кода из Telegram. Хранится в «Паролях» iCloud." />
        <PillButton label="Создать Passkey" icon="face" loading={busy === 'passkey'} onPress={() => void createKey(mode)} />
        <ErrorLine text={error} />
        <View style={styles.footer}>
          <TextLink label="Не сейчас" muted onPress={() => { setError(null); setMode({ kind: 'success', done: mode.done }); }} />
        </View>
      </HubScreen>
    );
  }

  if (mode.kind === 'tg') {
    return (
      <HubScreen hero={hero} stepKey="tg">
        <TelegramWait
          phase={mode.phase}
          opened
          expiresAt={mode.expiresAt}
          hint="Нажмите «Да, это я» у Tai и вернитесь в приложение."
          onOpen={() => void Linking.openURL(mode.ticket.botUrl)}
          onRetry={() => { setMode({ kind: 'form' }); void telegram(); }}
          onCancel={() => setMode({ kind: 'form' })}
        />
      </HubScreen>
    );
  }

  if (mode.kind === 'legacyWait') {
    return (
      <HubScreen hero={hero} stepKey="legacyWait">
        <TelegramWait
          phase={mode.phase}
          opened={mode.opened}
          expiresAt={mode.expiresAt}
          note={mode.note}
          hint="Нажмите «Войти» у Tai и вернитесь в приложение."
          onOpen={() => { setMode({ ...mode, opened: true }); void Linking.openURL(mode.start.deepLink); }}
          onRetry={() => { setMode({ kind: 'legacy' }); void legacyStart(); }}
          onCancel={() => setMode({ kind: 'legacy' })}
        />
      </HubScreen>
    );
  }

  if (mode.kind === 'legacy') {
    return (
      <HubScreen hero={hero} stepKey="legacy">
        <HubTitle text="Вход через" accent="Tai" size={20}
          sub="Старый вход: подтвердите у бота клуба в Telegram. Дальше касса открывается по Face ID или PIN." />
        <GlassButton label="Войти через Telegram" icon="tg" telegram loading={busy === 'legacy'} onPress={() => void legacyStart()} />
        <ErrorLine text={error} />
        <View style={styles.footer}>
          <TextLink label="Войти через HUB ID" onPress={() => { setError(null); setMode({ kind: 'form' }); }} />
        </View>
      </HubScreen>
    );
  }

  return (
    <HubScreen hero={hero} stepKey="form">
      <Animated.View style={[styles.form, shake]}>
        <HubField
          label="Номер телефона"
          icon="phone"
          prefix="+7"
          value={formatDigits(digits)}
          onChangeText={(t) => { setDigits(nationalDigits(t)); setError(null); }}
          placeholder="999 000-00-00"
          keyboardType="phone-pad"
          textContentType="username"
          autoComplete="tel"
          invalid={!!error && digits.length < 10}
        />
        <HubField
          label="Пароль HUB ID"
          icon="lock"
          value={password}
          onChangeText={(t) => { setPassword(t); setError(null); }}
          placeholder="Пароль"
          secureTextEntry
          textContentType="password"
          autoComplete="password"
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
        />
      </Animated.View>
      <ErrorLine text={error} />
      {linkUrl ? <TextLink label="Связать профиль в Telegram" onPress={() => void Linking.openURL(linkUrl)} /> : null}
      <PillButton label="Войти" arrow loading={busy === 'password'} onPress={() => void submit()} />
      <OrDivider />
      <View style={styles.row}>
        <GlassButton label="Telegram" icon="tg" telegram flex loading={busy === 'telegram'} onPress={() => void telegram()} />
        {HubPasskey.available ? (
          <GlassButton label="Passkey" icon="face" flex loading={busy === 'passkey'} onPress={() => void passkey()} />
        ) : null}
      </View>
      <View style={styles.footer}>
        <TextLink label="Вход через Tai по-старому — тоже работает" muted onPress={() => { setError(null); setMode({ kind: 'legacy' }); }} />
        <View style={styles.row}>
          <TextLink label="Регистрация и пароль" onPress={() => void Linking.openURL(hubIdPage)} />
          <TextLink label={`Сменить клуб · ${clubName}`} muted onPress={onChangeClub} />
        </View>
      </View>
    </HubScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12 },
  footer: { gap: 14, marginTop: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
});
