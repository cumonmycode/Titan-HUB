import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { SheetHeader } from '@/components/new-check-parts';
import { PlayerSearch } from '@/components/player-picker';
import { Text } from '@/components/text';
import { haptic } from '@/lib/haptics';
import type { PlayerSearchItem } from '@/lib/pos-api';
import { useClubKey } from '@/lib/queries';
import { linkPersonClient, useSmmPerson } from '@/lib/smm-people';
import { colors, space, type } from '@/lib/theme';

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Кто на фото: поиск по клиентам клуба. Тот же клиент уже в другой папке — папки объединятся. */
export default function PersonClientSheet() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const club = useClubKey();
  const person = useSmmPerson(id).data?.person;
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);

  const apply = async (profileId: string | null) => {
    if (busy) return;
    setBusy(true);
    try {
      const target = await linkPersonClient(club, id, profileId);
      haptic.success();
      if (target === id) router.back();
      else router.dismissTo({ pathname: '/manage/smm/person', params: { id: target } });
    } catch (error) {
      haptic.error();
      Alert.alert('Не сохранилось', errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.sheet}>
      <SheetHeader title="Кто это?" onClose={() => router.back()} />
      <Text style={[type.footnote, styles.hint]}>
        {person?.client ? `Сейчас: ${person.client.nickname}. Найдите другого клиента, чтобы заменить.` : 'Найдите клиента клуба — имя папки возьмётся из его карточки.'}
      </Text>
      <PlayerSearch query={query} onQuery={setQuery} onPlayer={(p: PlayerSearchItem) => void apply(p.id)} />
      {person?.client ? (
        <Pressable style={({ pressed }) => [styles.textButton, pressed && styles.pressed]} onPress={() => void apply(null)} disabled={busy} accessibilityRole="button">
          <Text style={[type.subhead, styles.destructive]}>{busy ? 'Сохраняем…' : 'Отвязать от клиента'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md, gap: space.md },
  hint: { color: colors.secondaryLabel, paddingHorizontal: space.xs },
  textButton: { alignSelf: 'center', paddingHorizontal: space.lg, paddingVertical: space.xs },
  destructive: { color: colors.red, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
