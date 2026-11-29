import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { FaceCover } from '@/components/smm/face-cover';
import { Text } from '@/components/text';
import { ApiError } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { usePageGutter } from '@/lib/layout';
import { useClubKey } from '@/lib/queries';
import { mergePerson, useSmmPeople, type SmmPerson } from '@/lib/smm-people';
import { colors, space, type } from '@/lib/theme';

const COLUMNS = 3;
const GAP = 10;

/**
 * «Люди» фотоархива: папка на каждого человека, обложка — его лицо. Подпишите папки —
 * Tai сможет делать картинки с конкретными людьми (если у человека отмечено согласие).
 * С параметром mergeFrom экран работает как выбор: «это тот же человек, что…».
 */
export default function SmmPeopleScreen() {
  const { mergeFrom = '' } = useLocalSearchParams<{ mergeFrom?: string }>();
  const router = useRouter();
  const club = useClubKey();
  const gutter = usePageGutter();
  const { width } = useWindowDimensions();
  const query = useSmmPeople();
  const people = (query.data?.people ?? []).filter((p) => p.id !== mergeFrom);
  const inner = Math.min(width - gutter.paddingLeft - gutter.paddingRight, 720);
  const tile = Math.floor((inner - GAP * (COLUMNS - 1)) / COLUMNS);
  const named = people.filter((p) => p.name).length;

  const pick = (person: SmmPerson) => {
    if (!mergeFrom) {
      router.push({ pathname: '/manage/smm/person', params: { id: person.id } });
      return;
    }
    Alert.alert('Объединить папки?', `Все фото переедут в папку «${person.name || 'Без имени'}».`, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Объединить',
        onPress: () =>
          void mergePerson(club, mergeFrom, person.id)
            .then(() => {
              haptic.success();
              router.dismissTo({ pathname: '/manage/smm/person', params: { id: person.id } });
            })
            .catch((error: unknown) => Alert.alert('Не объединилось', error instanceof ApiError || error instanceof Error ? error.message : String(error))),
      },
    ]);
  };

  return (
    <View style={styles.screen}>
      <Stack.Title>{mergeFrom ? 'Это тот же человек, что…' : 'Люди'}</Stack.Title>
      {!query.data ? (
        <View style={styles.center}>{query.error ? <Text style={[type.body, styles.secondary]}>{query.error.message}</Text> : <ActivityIndicator />}</View>
      ) : (
        <FlatList
          data={people}
          keyExtractor={(p) => p.id}
          numColumns={COLUMNS}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[styles.content, gutter]}
          columnWrapperStyle={styles.row}
          initialNumToRender={18}
          ListHeaderComponent={
            <Text style={[type.footnote, styles.secondary, styles.note]}>
              {mergeFrom
                ? 'Выберите папку того же человека — фото объединятся.'
                : people.length
                  ? `${people.length} человек, подписано ${named}. Откройте папку, чтобы подписать имя, убрать чужие фото или отметить согласие на генерацию.`
                  : 'Папок пока нет — их соберут, когда архив разберут по лицам.'}
            </Text>
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => pick(item)} style={({ pressed }) => [styles.item, { width: tile }, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={`${item.name || 'Без имени'}, ${item.photos} фото`}>
              {item.cover ? <FaceCover uri={item.cover.url} face={item.cover.face} size={tile} radius={tile / 2} recyclingKey={item.id} /> : <View style={[styles.empty, { width: tile, height: tile, borderRadius: tile / 2 }]} />}
              <Text style={[type.subhead, item.name ? styles.label : styles.secondary, styles.name]} numberOfLines={1}>
                {item.name || 'Без имени'}
              </Text>
              <Text style={[type.caption1, styles.secondary, styles.center]} numberOfLines={1}>
                {`${item.photos} фото${item.consent ? ' · можно рисовать' : ''}`}
              </Text>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.groupedBackground },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', textAlign: 'center' },
  content: { gap: space.lg, paddingTop: space.md, paddingBottom: space.xxxl },
  row: { gap: GAP },
  item: { alignItems: 'center', gap: 4 },
  name: { fontWeight: '600', textAlign: 'center' },
  label: { color: colors.label },
  secondary: { color: colors.secondaryLabel },
  note: { marginBottom: space.sm },
  empty: { backgroundColor: colors.fill },
  pressed: { opacity: 0.7 },
});
