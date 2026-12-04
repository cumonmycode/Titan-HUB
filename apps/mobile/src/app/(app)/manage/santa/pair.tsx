import { ContentUnavailableView, Form, Host, ProgressView, Section, Text } from '@expo/ui/swift-ui';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { LinkRow } from '@/components/native-form';
import { haptic } from '@/lib/haptics';
import { useClubKey } from '@/lib/queries';
import { setSantaPair, useSantaPairs, type SantaPair } from '@/lib/santa-api';

/** Выбор другого подопечного для одного Санты. Остальные пары сервер поправит сам. */
export default function SantaPairScreen() {
  const { santaId } = useLocalSearchParams<{ santaId: string }>();
  const router = useRouter();
  const club = useClubKey();
  const query = useSantaPairs();
  const [busy, setBusy] = useState(false);
  const pairs = query.data?.pairs ?? [];
  const santa = pairs.find((p) => p.id === santaId);

  const save = async (recipientId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await setSantaPair(club, santaId, recipientId);
      haptic.success();
      router.back();
    } catch (error) {
      haptic.error();
      Alert.alert('Не сохранилось', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const choose = (person: SantaPair) => {
    if (!santa || person.id === santa.recipientId) return;
    if (query.data?.status !== 'drawn') return void save(person.id);
    Alert.alert('Поменять подопечного?', `${santa.name} будет дарить: ${person.name}. Пары уже разосланы — Tai сразу напишет всем, у кого подопечный изменился.`, [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Поменять', onPress: () => void save(person.id) },
    ]);
  };

  return (
    <>
      <Stack.Title>Кому дарит</Stack.Title>
      <Host style={{ flex: 1 }} useViewportSizeMeasurement>
        <Form>
          {santa ? (
            <Section title={santa.name} footer={<Text>Прежний подопечный перейдёт к другому Санте, без подарка никто не останется.</Text>}>
              {pairs
                .filter((p) => p.id !== santaId)
                .map((person) => (
                  <LinkRow
                    key={person.id}
                    icon={person.id === santa.recipientId ? 'checkmark' : 'person.fill'}
                    color={person.id === santa.recipientId ? '#34C759' : '#8E8E93'}
                    title={person.name}
                    value={person.id === santa.recipientId ? 'сейчас' : undefined}
                    onPress={() => choose(person)}
                  />
                ))}
            </Section>
          ) : (
            <Section>{query.isLoading ? <ProgressView /> : <ContentUnavailableView title="Пара не найдена" systemImage="gift" description="Список изменился — вернитесь назад." />}</Section>
          )}
        </Form>
      </Host>
    </>
  );
}
