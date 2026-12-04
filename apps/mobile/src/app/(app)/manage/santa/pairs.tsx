import { ContentUnavailableView, Form, Host, ProgressView, Section, Text } from '@expo/ui/swift-ui';
import { refreshable } from '@expo/ui/swift-ui/modifiers';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { ActionRow, LinkRow } from '@/components/native-form';
import { haptic } from '@/lib/haptics';
import { useClubKey } from '@/lib/queries';
import { drawSantaPairs, sendSantaPairs, useSantaPairs, type SantaPair } from '@/lib/santa-api';

const statusOf = (pair: SantaPair, sent: boolean): string | undefined => (!sent ? undefined : pair.ready ? 'готов' : pair.delivered ? undefined : 'не получил');

const MIN_PLAYERS = 3;

/**
 * Пары Тайного Санты — только организатору: провести жеребьёвку, посмотреть итог, тапом
 * выбрать другого подопечного и разослать. До рассылки участники ничего не знают.
 */
export default function SantaPairsScreen() {
  const router = useRouter();
  const query = useSantaPairs();
  const pairs = query.data?.pairs ?? [];
  const names = new Map(pairs.map((p) => [p.id, p.name]));
  const sent = query.data?.status === 'drawn';
  const club = useClubKey();
  const [busy, setBusy] = useState(false);
  const canDraw = query.data?.status === 'review' && query.data.players >= MIN_PLAYERS;

  const run = async (action: (club: string) => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action(club);
      haptic.success();
    } catch (error) {
      haptic.error();
      Alert.alert('Не получилось', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  const confirmSend = () =>
    Alert.alert('Разослать всем?', `Каждый из ${pairs.length} участников узнает в личке с Tai, кому готовит подарок.`, [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Разослать', onPress: () => void run(sendSantaPairs) },
    ]);
  const confirmShuffle = () =>
    Alert.alert('Перемешать заново?', 'Все пары, включая поправленные вручную, составятся заново.', [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Перемешать', style: 'destructive', onPress: () => void run(drawSantaPairs) },
    ]);

  return (
    <>
      <Stack.Title>Пары</Stack.Title>
      <Host style={{ flex: 1 }} useViewportSizeMeasurement>
        <Form modifiers={[refreshable(async () => void (await query.refetch()))]}>
          {pairs.length ? (
            <Section
              footer={
                <Text>
                  {sent
                    ? 'Пары уже разосланы. Если поменять подопечного, Tai сразу напишет всем, у кого он изменился.'
                    : 'Это черновик: участники ничего не знают, пока вы не разошлёте пары. Нажмите на человека, чтобы выбрать ему другого подопечного.'}
                </Text>
              }>
              {pairs.map((pair) => (
                <LinkRow
                  key={pair.id}
                  icon="gift.fill"
                  color="#34C759"
                  title={pair.name}
                  subtitle={`дарит: ${names.get(pair.recipientId) ?? '—'}`}
                  value={statusOf(pair, sent)}
                  onPress={() => router.push({ pathname: '/manage/santa/pair', params: { santaId: pair.id } })}
                />
              ))}
            </Section>
          ) : (
            <Section>
              {query.isLoading ? (
                <ProgressView />
              ) : query.isError ? (
                <ContentUnavailableView title="Не загрузилось" systemImage="wifi.exclamationmark" description={query.error.message} />
              ) : (
                <ContentUnavailableView title="Пар пока нет" systemImage="gift" description={canDraw ? 'Проведите жеребьёвку — итог увидите только вы.' : 'Жеребьёвка станет доступна, когда закроется запись и наберётся минимум три участника.'} />
              )}
            </Section>
          )}
          {canDraw ? (
            <Section>
              {pairs.length ? <ActionRow title="Разослать всем" icon="paperplane.fill" disabled={busy} onPress={confirmSend} /> : null}
              {pairs.length ? (
                <ActionRow title="Перемешать заново" icon="shuffle" disabled={busy} onPress={confirmShuffle} />
              ) : (
                <ActionRow title="Провести жеребьёвку" icon="shuffle" disabled={busy} onPress={() => void run(drawSantaPairs)} />
              )}
            </Section>
          ) : null}
        </Form>
      </Host>
    </>
  );
}
