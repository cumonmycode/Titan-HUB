import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Pressable, StyleSheet, View } from 'react-native';

import { Text, TextInput } from '@/components/text';
import { ApiError } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { hubId, linkBotUrl, type HubIdEntry, type HubIdTicket } from '@/lib/hubId';
import { colors, space, type } from '@/lib/theme';

const POLL_MS = 2000;
const NEON = '#7645f3';

/**
 * Вход в HUB через HUB ID: номер и пароль или подтверждение в Telegram (бот Tai).
 * Регистрация и сброс пароля — на странице HUB ID. Старый вход через Tai — «Другие способы».
 */
export function HubIdStep({ clubName, hubIdPage, onEntry, onLegacy }: {
  clubName: string;
  hubIdPage: string;
  onEntry: (entry: HubIdEntry) => Promise<void>;
  onLegacy: () => void;
}) {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'password' | 'telegram' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const [ticket, setTicket] = useState<HubIdTicket | null>(null);
  const ticketRef = useRef<HubIdTicket | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const fail = (e: unknown, fallback: string) => {
    haptic.error();
    setLinkUrl(e instanceof ApiError ? linkBotUrl(e.data) : null);
    setError(e instanceof ApiError ? e.message : fallback);
  };

  const enter = async (accessToken: string) => {
    const entry = await hubId.exchange({ accessToken });
    haptic.success();
    await onEntry(entry);
  };

  const poll = async () => {
    const t = ticketRef.current;
    if (!t) return;
    stop();
    try {
      const r = await hubId.poll(t);
      if (r.status === 'confirmed') {
        ticketRef.current = null;
        setTicket(null);
        await enter(r.session.accessToken);
        return;
      }
      if (r.status !== 'pending') {
        ticketRef.current = null;
        setTicket(null);
        haptic.error();
        setError(r.status === 'rejected' ? 'Вход отклонён в Telegram' : 'Ссылка устарела — начните заново');
        return;
      }
    } catch (e) {
      if (e instanceof ApiError && e.status !== 0) {
        ticketRef.current = null;
        setTicket(null);
        fail(e, 'Не удалось войти');
        return;
      }
    }
    timer.current = setTimeout(() => void poll(), POLL_MS);
  };

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && ticketRef.current) void poll();
    });
    return () => {
      sub.remove();
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async () => {
    if (busy || !phone.trim() || !password) return;
    setBusy('password');
    setError(null);
    try {
      const session = await hubId.login(phone.trim(), password);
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
    try {
      const t = await hubId.telegramStart();
      ticketRef.current = t;
      setTicket(t);
      await Linking.openURL(t.botUrl);
      timer.current = setTimeout(() => void poll(), POLL_MS);
    } catch (e) {
      fail(e, 'Не удалось открыть Telegram');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.block}>
      <Text style={[type.subhead, styles.secondary]} numberOfLines={1}>{clubName}</Text>
      <Text style={[type.title2, styles.title]}>{ticket ? 'Подтвердите в Telegram' : 'Вход через HUB ID'}</Text>
      {ticket ? (
        <>
          <Text style={[type.body, styles.secondary, styles.center]}>Нажмите «Войти» у Tai и вернитесь в приложение</Text>
          <Pressable onPress={() => void Linking.openURL(ticket.botUrl)} style={({ pressed }) => [styles.primary, pressed && styles.pressed]} accessibilityRole="button">
            <Text style={[type.headline, styles.primaryText]}>Открыть Telegram</Text>
          </Pressable>
          <View style={styles.row}>
            <ActivityIndicator color={colors.secondaryLabel} />
            <Text style={[type.subhead, styles.secondary]}>Ждём подтверждения…</Text>
          </View>
        </>
      ) : (
        <>
          <Text style={[type.body, styles.secondary, styles.center]}>Один номер и пароль для HUB, приложений клуба и MafBoard</Text>
          <TextInput style={[type.body, styles.input]} value={phone} onChangeText={(v) => { setPhone(v); setError(null); }}
            placeholder="Телефон" placeholderTextColor={colors.tertiaryLabel} keyboardType="phone-pad"
            textContentType="username" autoComplete="tel" accessibilityLabel="Телефон" />
          <TextInput style={[type.body, styles.input]} value={password} onChangeText={(v) => { setPassword(v); setError(null); }}
            placeholder="Пароль HUB ID" placeholderTextColor={colors.tertiaryLabel} secureTextEntry
            textContentType="password" autoComplete="password" returnKeyType="go" onSubmitEditing={() => void submit()}
            accessibilityLabel="Пароль HUB ID" />
          <Pressable onPress={() => void submit()} disabled={busy !== null || !phone.trim() || !password}
            style={({ pressed }) => [styles.primary, (pressed || busy === 'password' || !phone.trim() || !password) && styles.pressed]} accessibilityRole="button">
            {busy === 'password' ? <ActivityIndicator color="#fff" /> : <Text style={[type.headline, styles.primaryText]}>Войти</Text>}
          </Pressable>
          <Pressable onPress={() => void telegram()} disabled={busy !== null}
            style={({ pressed }) => [styles.secondaryButton, (pressed || busy === 'telegram') && styles.pressed]} accessibilityRole="button">
            {busy === 'telegram' ? <ActivityIndicator color={colors.label} /> : <Text style={[type.headline, styles.title]}>Войти через Telegram</Text>}
          </Pressable>
        </>
      )}
      {error && <Text style={[type.subhead, styles.error]}>{error}</Text>}
      {linkUrl && (
        <Pressable onPress={() => void Linking.openURL(linkUrl)} hitSlop={8} accessibilityRole="link">
          <Text style={[type.subhead, styles.link]}>Связать профиль в Telegram</Text>
        </Pressable>
      )}
      <View style={styles.footer}>
        <Pressable onPress={() => void Linking.openURL(hubIdPage)} hitSlop={8} accessibilityRole="link">
          <Text style={[type.subhead, styles.link]}>Регистрация и сброс пароля</Text>
        </Pressable>
        <Pressable onPress={() => { stop(); ticketRef.current = null; onLegacy(); }} hitSlop={8} accessibilityRole="button">
          <Text style={[type.subhead, styles.secondary]}>Другие способы</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { alignItems: 'center', gap: space.md, alignSelf: 'stretch' },
  title: { color: colors.label },
  secondary: { color: colors.secondaryLabel },
  center: { textAlign: 'center' },
  link: { color: colors.accent },
  error: { color: colors.red, textAlign: 'center' },
  input: {
    alignSelf: 'stretch',
    minHeight: 50,
    borderRadius: 14,
    paddingHorizontal: space.lg,
    backgroundColor: colors.fill,
    color: colors.label,
  },
  primary: {
    alignSelf: 'stretch',
    minHeight: 52,
    borderRadius: 999,
    backgroundColor: NEON,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: '#fff' },
  secondaryButton: {
    alignSelf: 'stretch',
    minHeight: 52,
    borderRadius: 999,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', marginTop: space.sm },
});
