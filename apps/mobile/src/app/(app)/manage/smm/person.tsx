import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { FaceCover } from '@/components/smm/face-cover';
import { ChipButton } from '@/components/smm/parts';
import { SwitchRow } from '@/components/settings-parts';
import { Text } from '@/components/text';
import { ToolbarMenu, ToolbarMenuAction } from '@/components/toolbar';
import { ApiError } from '@/lib/api';
import { promptText } from '@/lib/dialog';
import { haptic } from '@/lib/haptics';
import { usePageGutter } from '@/lib/layout';
import { useClubKey } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { deletePerson, patchPerson, removePersonPhoto, useSmmPerson, type SmmPersonPhoto } from '@/lib/smm-people';
import { colors, space, type } from '@/lib/theme';

const COLUMNS = 3;
const GAP = 4;
const AVATAR = 112;
const fail = (title: string) => (error: unknown) => Alert.alert(title, error instanceof ApiError || error instanceof Error ? error.message : String(error));

/**
 * Папка человека: все его фото из архива. Подпишите имя, уберите чужие фото, отметьте
 * согласие — тогда Tai сможет делать картинки с этим человеком.
 */
export default function SmmPersonScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const club = useClubKey();
  const gutter = usePageGutter();
  const { width } = useWindowDimensions();
  const isOwner = useSession((s) => s.user?.role === 'owner');
  const query = useSmmPerson(id);
  const person = query.data?.person;
  const photos = query.data?.photos ?? [];
  const inner = Math.min(width - gutter.paddingLeft - gutter.paddingRight, 720);
  const tile = Math.floor((inner - GAP * (COLUMNS - 1)) / COLUMNS);

  if (!person) {
    return <View style={[styles.screen, styles.center]}>{query.error ? <Text style={[type.body, styles.secondary]}>{query.error.message}</Text> : <ActivityIndicator />}</View>;
  }

  const pickClient = () => router.push({ pathname: '/manage/smm/person-client', params: { id: person.id } });
  const rename = () =>
    promptText(
      'Подписать вручную',
      'Если человека нет среди клиентов — имя или ник, как его зовут в клубе.',
      [
        { text: 'Отмена', style: 'cancel' },
        { text: 'Сохранить', onPress: (name?: string) => void patchPerson(club, person.id, { name: name?.trim() ?? '' }).then(() => haptic.light()).catch(fail('Не сохранилось')) },
      ],
      'plain-text',
      person.name,
    );
  const openPhoto = (photo: SmmPersonPhoto) =>
    Alert.alert(photo.description || 'Фото', undefined, [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Сделать обложкой', onPress: () => void patchPerson(club, person.id, { cover: photo.id }).catch(fail('Не получилось')) },
      { text: 'Здесь не этот человек', style: 'destructive', onPress: () => void removePersonPhoto(club, person.id, photo.id).then(() => haptic.light()).catch(fail('Не убралось')) },
    ]);
  const remove = () =>
    Alert.alert('Убрать папку?', 'Фото останутся в архиве, пропадёт только подпись.', [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Убрать', style: 'destructive', onPress: () => void deletePerson(club, person.id).then(() => router.back()).catch(fail('Не убралось')) },
    ]);
  const cover = photos.find((p) => p.id === person.cover?.id) ?? photos[0];

  return (
    <View style={styles.screen}>
      <Stack.Title>{person.name || 'Без имени'}</Stack.Title>
      <Stack.Toolbar placement="right">
        <ToolbarMenu icon="ellipsis" accessibilityLabel="Ещё">
          <ToolbarMenuAction icon="person.crop.circle" onPress={pickClient}>
            {person.client ? 'Другой клиент' : 'Выбрать клиента'}
          </ToolbarMenuAction>
          {!person.client ? (
            <ToolbarMenuAction icon="pencil" onPress={rename}>
              Подписать вручную
            </ToolbarMenuAction>
          ) : null}
          <ToolbarMenuAction icon="person.2" onPress={() => router.push({ pathname: '/manage/smm/people', params: { mergeFrom: person.id } })}>
            Это тот же человек, что…
          </ToolbarMenuAction>
          {isOwner ? (
            <ToolbarMenuAction icon="trash" destructive onPress={remove}>
              Убрать папку
            </ToolbarMenuAction>
          ) : null}
        </ToolbarMenu>
      </Stack.Toolbar>
      <FlatList
        data={photos}
        keyExtractor={(p) => p.id}
        numColumns={COLUMNS}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, gutter]}
        columnWrapperStyle={styles.row}
        initialNumToRender={24}
        windowSize={7}
        ListHeaderComponent={
          <View style={styles.head}>
            {cover ? <FaceCover uri={cover.url} face={cover.face} size={AVATAR} radius={AVATAR / 2} recyclingKey={cover.id} /> : null}
            <Pressable onPress={pickClient} accessibilityRole="button" accessibilityLabel={person.name ? `${person.name}, выбрать другого клиента` : 'Выбрать клиента'}>
              <Text style={[type.title2, person.name ? styles.label : styles.secondary, styles.bold]}>{person.name || 'Без имени'}</Text>
            </Pressable>
            {person.client ? (
              <ChipButton title="Карточка клиента" icon="person.crop.circle" onPress={() => router.push({ pathname: '/manage/clients/[clientId]', params: { clientId: person.client!.id } })} />
            ) : (
              <ChipButton title="Выбрать клиента" icon="person.crop.circle" onPress={pickClient} />
            )}
            <View style={styles.card}>
              <SwitchRow
                icon="sparkles"
                title="Можно рисовать с ним"
                subtitle="Человек согласен, чтобы Tai делал картинки с его лицом. Без отметки его фото в генерацию не идут."
                value={person.consent}
                disabled={!isOwner}
                onChange={(consent) => void patchPerson(club, person.id, { consent }).catch(fail('Не сохранилось'))}
              />
            </View>
            <Text style={[type.footnote, styles.secondary]}>{`${photos.length} фото. Нажмите на фото, если на нём не этот человек.`}</Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => openPhoto(item)} style={({ pressed }) => pressed && styles.pressed} accessibilityRole="button" accessibilityLabel={item.description || 'Фото'}>
            <Image source={{ uri: item.thumb }} style={[styles.photo, { width: tile, height: tile }]} contentFit="cover" recyclingKey={item.id} transition={150} />
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.groupedBackground },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { gap: GAP, paddingTop: space.md, paddingBottom: space.xxxl },
  row: { gap: GAP },
  head: { alignItems: 'center', gap: space.md, marginBottom: space.md },
  card: { alignSelf: 'stretch', backgroundColor: colors.card, borderRadius: 14, borderCurve: 'continuous', overflow: 'hidden' },
  label: { color: colors.label },
  secondary: { color: colors.secondaryLabel, textAlign: 'center' },
  bold: { fontWeight: '700' },
  photo: { borderRadius: 6, backgroundColor: colors.fill },
  pressed: { opacity: 0.7 },
});
