import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { Appear, PressScale, Skeleton, glide } from '@/components/smm/motion';
import { BigButton, Card, ChipButton, ErrorBanner, ProgressBanner, SectionTitle } from '@/components/smm/parts';
import { SwitchRow } from '@/components/settings-parts';
import { Text } from '@/components/text';
import { ToolbarMenu, ToolbarMenuAction } from '@/components/toolbar';
import { ApiError } from '@/lib/api';
import { promptText } from '@/lib/dialog';
import { haptic } from '@/lib/haptics';
import { usePageGutter } from '@/lib/layout';
import { useClubKey } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { knowledgeRequest, pickPhotos, uploadZonePhotos, useSmmKnowledge, type SmmZone } from '@/lib/smm-knowledge';

type ZonePhoto = SmmZone['photos'][number];
import { colors, space, type, useAccentHex } from '@/lib/theme';

const COLUMNS = 3;
const GAP = 6;
const fail = (title: string) => (error: unknown) => Alert.alert(title, error instanceof ApiError || error instanceof Error ? error.message : String(error));

/**
 * Зона клуба (вход, коридор, кабинки, зал…): фото с разных ракурсов, ваше описание и
 * то, что Tai увидел на фото. По ним Tai рисует картинки и видео в этом помещении —
 * когда сюжет публикации у вас в клубе.
 */
export default function SmmZoneScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const zone = useSmmKnowledge().data?.zones.find((z) => z.id === id);
  if (!zone) {
    return (
      <View style={[styles.screen, styles.centerBox]}>
        <ActivityIndicator />
      </View>
    );
  }
  return <ZoneView zone={zone} />;
}

function ZoneView({ zone }: { zone: SmmZone }) {
  const router = useRouter();
  const club = useClubKey();
  const gutter = usePageGutter();
  const accent = useAccentHex();
  const { width } = useWindowDimensions();
  const isOwner = useSession((s) => s.user?.role === 'owner');
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const inner = Math.min(width - gutter.paddingLeft - gutter.paddingRight, 640);
  const tile = Math.floor((inner - GAP * (COLUMNS - 1)) / COLUMNS);

  const addPhotos = async () => {
    const assets = await pickPhotos('Фото зоны');
    if (!assets.length) return;
    setUploading({ done: 0, total: assets.length });
    try {
      await uploadZonePhotos(club, zone.id, assets, (done) => setUploading({ done, total: assets.length }));
      haptic.success();
    } catch (error) {
      fail('Фото не загрузилось')(error);
    } finally {
      setUploading(null);
    }
  };
  const removePhoto = (photoId: string) =>
    Alert.alert('Убрать фото?', 'Tai перестанет опираться на этот ракурс.', [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Убрать', style: 'destructive', onPress: () => void knowledgeRequest(club, 'delete', `/smm/zones/${zone.id}/photos/${photoId}`).catch(fail('Не убралось')) },
    ]);
  const editView = (photo: ZonePhoto, n: number) =>
    promptText(
      `Ракурс фото ${n}`,
      'Где стоит камера и куда смотрит, что слева, справа и в глубине. Пусто — пусть опишет Tai.',
      [
        { text: 'Отмена', style: 'cancel' },
        { text: 'Сохранить', onPress: (view?: string) => void knowledgeRequest(club, 'patch', `/smm/zones/${zone.id}/photos/${photo.id}`, { view: view?.trim() ?? '' }).then(() => haptic.light()).catch(fail('Не сохранилось')) },
      ],
      'plain-text',
      photo.view,
    );
  const openPhoto = (photo: ZonePhoto, n: number) =>
    Alert.alert(`Фото ${n}`, photo.view || 'Ракурс не описан — Tai опишет его, когда посмотрит зону.', [
      { text: 'Отмена', style: 'cancel' },
      { text: photo.view ? 'Изменить ракурс' : 'Описать ракурс', onPress: () => editView(photo, n) },
      { text: 'Убрать фото', style: 'destructive', onPress: () => removePhoto(photo.id) },
    ]);
  const described = zone.photos.some((p) => !!p.view);
  const describe = () => void knowledgeRequest(club, 'post', `/smm/zones/${zone.id}/describe`).then(() => haptic.light()).catch(fail('Tai не начал'));
  const rename = () =>
    promptText(
      'Название зоны',
      undefined,
      [
        { text: 'Отмена', style: 'cancel' },
        { text: 'Сохранить', onPress: (title?: string) => void (title?.trim() ? knowledgeRequest(club, 'patch', `/smm/zones/${zone.id}`, { title: title.trim() }).catch(fail('Не сохранилось')) : undefined) },
      ],
      'plain-text',
      zone.title,
    );
  const remove = () =>
    Alert.alert(`Удалить зону «${zone.title}»?`, 'Фото и описание зоны уйдут из базы знаний.', [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Удалить', style: 'destructive', onPress: () => void knowledgeRequest(club, 'delete', `/smm/zones/${zone.id}`).then(() => router.back()).catch(fail('Не удалилось')) },
    ]);
  const canDescribe = zone.photos.length > 0 || !!zone.ownerText.trim();

  return (
    <ScrollView style={styles.screen} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, gutter]}>
      <Stack.Title>{zone.title}</Stack.Title>
      {isOwner ? (
        <Stack.Toolbar placement="right">
          <ToolbarMenu icon="ellipsis" accessibilityLabel="Ещё">
            <ToolbarMenuAction icon="pencil" onPress={rename}>
              Переименовать
            </ToolbarMenuAction>
            <ToolbarMenuAction icon="trash" destructive onPress={remove}>
              Удалить зону
            </ToolbarMenuAction>
          </ToolbarMenu>
        </Stack.Toolbar>
      ) : null}

      <Text style={[type.footnote, styles.secondary]}>Снимите зону с 3–6 ракурсов: общий план от входа, с противоположной стороны, крупно — стол, бар, декор. Лучше вечером, при своём свете, без людей в кадре.</Text>

      <View style={styles.grid}>
        {zone.photos.map((photo, i) => (
          <Animated.View key={photo.id} entering={FadeIn.duration(200).delay(Math.min(i, 6) * 30)} exiting={FadeOut.duration(150)} layout={glide}>
            <PressScale onPress={() => openPhoto(photo, i + 1)} scaleTo={0.95} accessibilityRole="button" accessibilityLabel={`Фото ${i + 1}${photo.view ? `: ${photo.view}` : ''}`}>
              <Image source={{ uri: photo.url }} style={[styles.photo, { width: tile, height: tile }]} contentFit="cover" transition={200} recyclingKey={photo.id} />
              <View style={styles.badge}>
                <Text style={[type.caption2, styles.badgeText]}>{i + 1}</Text>
              </View>
            </PressScale>
          </Animated.View>
        ))}
        {uploading ? (
          <View style={{ width: tile, height: tile }}>
            <Skeleton style={StyleSheet.absoluteFill} />
            <View style={styles.tileCenter}>
              <Text style={[type.caption1, styles.secondary]}>{`${uploading.done} из ${uploading.total}`}</Text>
            </View>
          </View>
        ) : (
          <PressScale onPress={() => void addPhotos()} scaleTo={0.95} style={[styles.add, { width: tile, height: tile, borderColor: `${accent}66` }]} accessibilityRole="button" accessibilityLabel="Добавить фото">
            <SymbolView name="plus" size={24} tintColor={accent} />
            <Text style={[type.caption1, { color: accent }]}>Фото</Text>
          </PressScale>
        )}
      </View>

      {described ? (
        <Appear index={1}>
          <SectionTitle title="Ракурсы" />
          <Card>
            {zone.photos.map((photo, i) =>
              photo.view ? (
                <PressScale key={photo.id} onPress={() => editView(photo, i + 1)} style={styles.viewRow} accessibilityRole="button" accessibilityLabel={`Ракурс фото ${i + 1}, изменить`}>
                  <Text style={[type.subhead, styles.viewNum, { color: accent }]}>{i + 1}</Text>
                  <Text style={[type.subhead, styles.label, styles.flex]}>{photo.view}</Text>
                  {photo.viewByOwner ? <SymbolView name="person.fill" size={12} tintColor={colors.tertiaryLabel} /> : null}
                </PressScale>
              ) : null,
            )}
          </Card>
          <Text style={[type.footnote, styles.secondary]}>По ракурсам Tai выбирает для сцены фото с подходящей точки. Нажмите, чтобы поправить.</Text>
        </Appear>
      ) : null}

      {isOwner ? (
        <View style={styles.switchCard}>
          <SwitchRow
            icon="suit.spade.fill"
            title="Главный игровой зал"
            subtitle="Здесь играют в мафию: всё про игру Tai рисует в этой зоне."
            value={!!zone.mainGame}
            onChange={(mainGame) => void knowledgeRequest(club, 'patch', `/smm/zones/${zone.id}`, { mainGame }).catch(fail('Не сохранилось'))}
          />
        </View>
      ) : null}

      <Appear index={1}>
        <SectionTitle title="Ваше описание" />
        <Card>
          <Text style={[type.subhead, zone.ownerText ? styles.label : styles.secondary]} selectable>
            {zone.ownerText || 'Для чего зона, сколько мест, что в ней стоит, какой свет — Tai допишет остальное по фото.'}
          </Text>
          <ChipButton title={zone.ownerText ? 'Изменить' : 'Описать'} icon="pencil" onPress={() => router.push({ pathname: '/manage/smm/edit-text', params: { zoneId: zone.id } })} />
        </Card>
      </Appear>

      <Appear index={2}>
        <SectionTitle title="Что видит Tai" />
        {zone.progress ? <ProgressBanner progress={zone.progress} /> : zone.error ? <ErrorBanner text={zone.error} /> : null}
        {zone.aiText ? (
          <Card>
            <Text style={[type.subhead, styles.label]} selectable>
              {zone.aiText}
            </Text>
          </Card>
        ) : (
          <Text style={[type.footnote, styles.secondary]}>Tai посмотрит фото и опишет помещение — планировку, свет, цвета, мебель — и ракурс каждого фото. По этому описанию сцены в клубе получаются похожими на настоящие.</Text>
        )}
        <BigButton title={zone.aiText ? 'Описать заново' : 'Tai, опиши зону'} icon="sparkles" disabled={!canDescribe || !!zone.progress} busy={!!zone.progress} onPress={describe} style={styles.describe} />
      </Appear>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.groupedBackground },
  centerBox: { alignItems: 'center', justifyContent: 'center' },
  content: { gap: space.md, paddingTop: space.md, paddingBottom: space.xxxl },
  label: { color: colors.label },
  secondary: { color: colors.secondaryLabel },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  photo: { borderRadius: 12, borderCurve: 'continuous', backgroundColor: colors.fill },
  add: { borderRadius: 12, borderCurve: 'continuous', borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 4 },
  tileCenter: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  describe: { marginTop: space.sm },
  flex: { flex: 1 },
  switchCard: { backgroundColor: colors.card, borderRadius: 14, borderCurve: 'continuous', overflow: 'hidden' },
  badge: { position: 'absolute', top: 6, left: 6, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)' },
  badgeText: { color: '#fff', fontWeight: '600' },
  viewRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingVertical: 4 },
  viewNum: { width: 18, fontWeight: '600' },
});
