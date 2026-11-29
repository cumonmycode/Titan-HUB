import { Button, ContentUnavailableView, Form, Host, ProgressView, Section, Text, Toggle } from '@expo/ui/swift-ui';
import { refreshable } from '@expo/ui/swift-ui/modifiers';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { ToolbarButton } from '@/components/toolbar';
import { haptic } from '@/lib/haptics';
import { queryClient } from '@/lib/query';
import { useClubKey } from '@/lib/queries';
import { setClientChat, setClientChats, useClientChats, welcomeClient, type ClientChat, type ClientChats, type WelcomeResult } from '@/lib/telegram-api';
import { colors } from '@/lib/theme';

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const GAMES: Record<NonNullable<ClientChats['games']>, string> = { sport: 'спортивную мафию', city: 'городскую мафию', both: 'спортивную и городскую мафию' };

/** Доступ по правилу чата, которое не выключить у одного человека: «всем» или «сотрудникам». */
const fixedReason = (item: ClientChat): string | null =>
  item.reason === 'everyone' ? 'чат открыт всем' : item.reason === 'staff' ? 'как сотруднику клуба' : null;

function chatLabel(item: ClientChat, on: boolean): string {
  const title = item.title || 'Чат';
  const fixed = fixedReason(item);
  if (fixed) return `${title} — ${fixed}`;
  if (!on && item.suggested) return `${title} — подходит по виду игры`;
  return title;
}

function welcomeText(result: WelcomeResult): string | null {
  if (result.sent) return null;
  return result.reason === 'no_telegram' ? 'У клиента не привязан Telegram — сообщение не отправлено.' : 'Клиент заблокировал бота — сообщение не дошло.';
}

function aboutText(data: ClientChats): string {
  return [
    data.games ? `Играет в ${GAMES[data.games]}.` : 'Во что играет — пока неизвестно.',
    data.pending ? 'Анкета ещё не подтверждена.' : null,
    data.hasTelegram ? null : 'Telegram не привязан — ссылки он получит после привязки.',
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * В какие чаты Telegram клиенту можно: Tai даст ссылку в личке (после номера телефона)
 * и пропустит заявку на вступление. Сам по себе клиент никуда не попадает — доступ
 * открывают только здесь.
 *
 * fresh=1 — окно сразу после заведения клиента: отмечаем чаты, «Готово» сохраняет выбор
 * и пишет клиенту в Telegram, куда открыт доступ (и ссылки на My Titan, если app≠0).
 */
export default function ClientChatsScreen() {
  const { clientId, fresh, app } = useLocalSearchParams<{ clientId: string; fresh?: string; app?: string }>();
  const query = useClientChats(clientId);
  const data = query.data;

  if (!data) {
    return (
      <Host style={{ flex: 1 }} useViewportSizeMeasurement>
        {query.isError ? <ContentUnavailableView title="Не загрузилось" systemImage="wifi.exclamationmark" description={errorText(query.error)} /> : <ProgressView />}
      </Host>
    );
  }
  return fresh === '1' ? <OnboardingChats clientId={clientId} data={data} offerApp={app !== '0'} /> : <ManageChats clientId={clientId} data={data} />;
}

/** Окно при заведении клиента: ничего не отмечено, пока владелец сам не выберет. */
function OnboardingChats({ clientId, data, offerApp }: { clientId: string; data: ClientChats; offerApp: boolean }) {
  const router = useRouter();
  const club = useClubKey();
  const [picked, setPicked] = useState<Set<string>>(() => new Set(data.items.filter((i) => i.reason === 'manual').map((i) => i.chatId)));
  const [notifyClient, setNotifyClient] = useState(data.hasTelegram);
  const [withApp, setWithApp] = useState(offerApp);
  const [busy, setBusy] = useState(false);

  const openCard = () => router.replace({ pathname: '/manage/clients/[clientId]', params: { clientId } });
  const toggle = (chatId: string, on: boolean) => {
    haptic.selection();
    setPicked((cur) => {
      const next = new Set(cur);
      if (on) next.add(chatId);
      else next.delete(chatId);
      return next;
    });
  };

  const done = async () => {
    setBusy(true);
    try {
      await setClientChats(clientId, [...picked]);
      const result = notifyClient && data.hasTelegram ? await welcomeClient(clientId, withApp) : null;
      void queryClient.invalidateQueries({ queryKey: [club, 'telegram', 'client-chats', clientId] });
      haptic.success();
      const problem = result ? welcomeText(result) : null;
      if (problem) Alert.alert('Доступ сохранён', problem, [{ text: 'OK', onPress: openCard }]);
      else openCard();
    } catch (error) {
      haptic.error();
      Alert.alert('Не сохранилось', errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Stack.Title>Доступ к чатам</Stack.Title>
      <Stack.Toolbar placement="left">
        <ToolbarButton onPress={openCard}>Пропустить</ToolbarButton>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <ToolbarButton variant="done" tintColor={colors.accent} disabled={busy} onPress={() => void done()}>
          {busy ? 'Сохраняем…' : 'Готово'}
        </ToolbarButton>
      </Stack.Toolbar>
      <Host style={{ flex: 1 }} useViewportSizeMeasurement>
        <Form>
          <Section footer={<Text>{aboutText(data)}</Text>}>
            <Text>Клиент заведён. Отметьте чаты, куда его пустить, — без отметки он туда не попадёт.</Text>
          </Section>
          {data.items.length ? (
            <Section title="Чаты клуба" footer={<Text>«Подходит по виду игры» — только подсказка, доступ даёт отметка.</Text>}>
              {data.items.map((item) => {
                if (fixedReason(item)) return <Toggle key={item.chatId} label={chatLabel(item, true)} isOn onIsOnChange={() => undefined} />;
                const on = picked.has(item.chatId);
                return <Toggle key={item.chatId} label={chatLabel(item, on)} isOn={on} onIsOnChange={(next) => toggle(item.chatId, next)} />;
              })}
            </Section>
          ) : (
            <Section>
              <Text>Бот пока не состоит ни в одном игровом или рабочем чате.</Text>
            </Section>
          )}
          <Section
            title="Сообщение клиенту"
            footer={<Text>{data.hasTelegram ? 'Tai напишет в личку: в какие чаты открыт доступ (кнопки-ссылки) и как поставить My Titan.' : 'Telegram не привязан — написать некуда.'}</Text>}>
            <Toggle label="Написать в Telegram" isOn={notifyClient && data.hasTelegram} onIsOnChange={(on) => setNotifyClient(on && data.hasTelegram)} />
            {notifyClient && data.hasTelegram ? <Toggle label="Предложить скачать My Titan" isOn={withApp} onIsOnChange={setWithApp} /> : null}
          </Section>
        </Form>
      </Host>
    </>
  );
}

/** Карточка клиента → «Чаты Telegram»: каждый переключатель сразу сохраняется. */
function ManageChats({ clientId, data }: { clientId: string; data: ClientChats }) {
  const club = useClubKey();
  const query = useClientChats(clientId);
  const key = [club, 'telegram', 'client-chats', clientId];
  const [sending, setSending] = useState(false);

  const toggle = (chatId: string, allow: boolean) => {
    haptic.selection();
    queryClient.setQueryData<ClientChats>(key, {
      ...data,
      manualOnly: true,
      items: data.items.map((item) => (item.chatId === chatId ? { ...item, manual: allow, reason: allow ? 'manual' : null } : item)),
    });
    setClientChat(clientId, chatId, allow)
      .then(() => queryClient.invalidateQueries({ queryKey: key }))
      .catch((error: unknown) => {
        void queryClient.invalidateQueries({ queryKey: key });
        Alert.alert('Не сохранилось', errorText(error));
      });
  };

  const sendLinks = () => {
    setSending(true);
    welcomeClient(clientId, false)
      .then((result) => {
        haptic.success();
        const problem = welcomeText(result);
        Alert.alert(problem ? 'Не отправлено' : 'Отправлено', problem ?? (result.sent && result.chats.length ? `Чаты: ${result.chats.join(', ')}.` : 'Клиенту пока не открыт ни один чат.'));
      })
      .catch((error: unknown) => {
        haptic.error();
        Alert.alert('Не отправлено', errorText(error));
      })
      .finally(() => setSending(false));
  };

  const anyOpen = data.items.some((i) => i.reason != null);

  return (
    <>
      <Stack.Title>Чаты Telegram</Stack.Title>
      <Host style={{ flex: 1 }} useViewportSizeMeasurement>
        <Form modifiers={[refreshable(async () => void (await query.refetch()))]}>
          <Section footer={<Text>{aboutText(data)}</Text>}>
            <Text>Включённые чаты Tai даст по просьбе в личке (после номера телефона) и пропустит заявку на вступление.</Text>
          </Section>
          {data.items.length ? (
            <Section
              title="Чаты клуба"
              footer={
                <Text>
                  {data.manualOnly
                    ? 'Доступ только по отметке: вид игры сам ничего не открывает.'
                    : 'Часть доступа открыта правилом «по виду игры». Любой переключатель переведёт клиента на ручной доступ — открытые чаты останутся открытыми.'}
                </Text>
              }>
              {data.items.map((item) => {
                if (fixedReason(item)) return <Toggle key={item.chatId} label={chatLabel(item, true)} isOn onIsOnChange={() => undefined} />;
                const on = item.reason != null;
                const label = `${chatLabel(item, on)}${on && item.reason === 'games' ? ' — по виду игры' : ''}${!item.invite ? ' (ссылки выключены)' : ''}`;
                return <Toggle key={item.chatId} label={label} isOn={on} onIsOnChange={(next) => toggle(item.chatId, next)} />;
              })}
            </Section>
          ) : (
            <Section>
              <Text>Бот пока не состоит ни в одном игровом или рабочем чате.</Text>
            </Section>
          )}
          {data.hasTelegram && anyOpen ? (
            <Section footer={<Text>Tai напишет клиенту в личку, в какие чаты открыт доступ, с кнопками-ссылками.</Text>}>
              <Button label={sending ? 'Отправляем…' : 'Отправить клиенту ссылки'} systemImage="paperplane" onPress={sending ? undefined : sendLinks} />
            </Section>
          ) : null}
        </Form>
      </Host>
    </>
  );
}
