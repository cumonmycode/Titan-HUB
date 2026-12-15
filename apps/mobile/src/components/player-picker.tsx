import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Text, TextInput } from '@/components/text';
import { GlassView } from '@/components/glass';
import { ClearButton } from '@/components/clear-button';
import { Avatar, BalanceChips, GlassCard, sheetStyles } from '@/components/new-check-parts';
import { useAutoFocus } from '@/lib/auto-focus';
import { formatMoney } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { newcomerToClient, useNewcomers, type Newcomer } from '@/lib/leads-api';
import {
  attachHubPerson,
  NicknameTakenError,
  preselectTariff,
  sortTariffs,
  TIER_LABEL,
  usePlayerSearch,
  useTariffs,
  type HubPerson,
  type PlayerSearchItem,
  type Tariff,
} from '@/lib/pos-api';
import { FONT_SCALE_MAX } from '@/lib/text-scale';
import { colors, space, type } from '@/lib/theme';

/** Поиск игрока и выбор тарифа — общие для «Нового чека» и смены клиента в открытом чеке. */

const RESULT_ROW_HEIGHT = 60;
/** Сколько людей из Telegram показывать: в ленте над полем и среди найденных. */
const NEWCOMER_STRIP = 12;
const NEWCOMER_MATCHES = 5;
const TELEGRAM = '#2AABEE';
const CHIP_WIDTH = 64;
/** Палитра веб-кассы для тарифов без своего цвета. */
const PALETTE = ['#8B5CF6', '#10B981', '#F59E0B', '#3B82F6', '#F43F5E', '#06B6D4'];

export function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

/** Поле поиска с фокусом при появлении и список найденных игроков под ним. */
export function PlayerSearch({
  query,
  onQuery,
  onPlayer,
  onCreate,
  excludeId,
  excludeIds,
  newcomers = false,
}: {
  query: string;
  onQuery: (q: string) => void;
  onPlayer: (player: PlayerSearchItem) => void;
  /** Если задан — при пустом результате предлагаем создать клиента с этим ником. */
  onCreate?: (nickname: string) => void;
  /** Игрок, которого не показываем (уже плательщик чека). */
  excludeId?: string | null;
  /** Игроки, которых не показываем (уже в составе). */
  excludeIds?: string[];
  /**
   * Показывать и тех, кто писал Tai в Telegram, но в базе их нет: лента над полем и
   * совпадения в поиске. Тап — клиент-новичок с привязанным Telegram, дальше как обычно.
   */
  newcomers?: boolean;
}) {
  const trimmed = query.trim();
  const debounced = useDebounced(trimmed, 250);
  const search = usePlayerSearch(debounced);
  const players = (search.data?.players ?? []).filter((p) => p.id !== excludeId && !excludeIds?.includes(p.id));
  const hubPerson = players.length === 0 ? (search.data?.hubPerson ?? null) : null;
  const typing = trimmed.length > 0;
  const waiting = typing && (debounced !== trimmed || search.isLoading);
  const focus = useAutoFocus();
  const matches = useNewcomers(debounced, newcomers && typing && debounced.length >= 2);
  const recent = useNewcomers('', newcomers && !typing);
  const found = typing ? (matches.data ?? []).slice(0, NEWCOMER_MATCHES) : [];
  const [adding, setAdding] = useState<string | null>(null);

  const pickNewcomer = (n: Newcomer) => {
    if (adding) return;
    haptic.selection();
    Alert.alert(`Завести «${n.name}» новичком?`, 'Писал Tai в Telegram — Telegram сразу привяжется к карточке клиента.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Завести',
        onPress: () => {
          setAdding(n.tgId);
          newcomerToClient(n.tgId)
            .then((client) => {
              haptic.success();
              onQuery('');
              onPlayer(client);
            })
            .catch((error: unknown) => {
              haptic.error();
              Alert.alert('Клиент не заведён', error instanceof Error ? error.message : String(error));
            })
            .finally(() => setAdding(null));
        },
      },
    ]);
  };

  // Человек из другого клуба MafHUB: добавляем в этот клуб и сразу выбираем.
  const addHubPerson = (person: HubPerson, nickname?: string) => {
    setAdding(person.accountId);
    attachHubPerson(debounced, nickname)
      .then((player) => {
        haptic.success();
        onQuery('');
        onPlayer(player);
      })
      .catch((error: unknown) => {
        haptic.error();
        if (error instanceof NicknameTakenError) {
          const other = `${error.nickname || person.nickname} 2`;
          Alert.alert('Ник занят', `${error.message}`, [
            { text: 'Отмена', style: 'cancel' },
            { text: `Добавить как «${other}»`, onPress: () => addHubPerson(person, other) },
          ]);
          return;
        }
        Alert.alert('Не добавлен', error instanceof Error ? error.message : String(error));
      })
      .finally(() => setAdding(null));
  };

  const pickHubPerson = (person: HubPerson) => {
    if (adding) return;
    haptic.selection();
    const from = person.homeClubName ? `Играет в клубе «${person.homeClubName}». ` : '';
    Alert.alert(`Добавить «${person.nickname}» в клуб?`, `${from}Одна учётка HUB ID: бонусы и баланс у каждого клуба свои.`, [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Добавить', onPress: () => addHubPerson(person) },
    ]);
  };

  return (
    // column-reverse: поле поиска внизу блока, у клавиатуры, результаты растут вверх —
    // как системный поиск в нижнем тулбаре iOS 26.
    <View style={styles.searchBlock}>
      <GlassView style={styles.searchField}>
        <SymbolView name="magnifyingglass" size={16} weight="medium" tintColor={colors.secondaryLabel} />
        <TextInput
          {...focus}
          value={query}
          onChangeText={onQuery}
          placeholder="Ник, имя, телефон или @telegram"
          placeholderTextColor={colors.tertiaryLabel}
          selectionColor={colors.accent}
          style={[type.body, styles.searchInput]}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
          accessibilityLabel="Поиск игрока"
        />
        <ClearButton visible={query.length > 0} onPress={() => onQuery('')} />
      </GlassView>

      {/* column-reverse: лента окажется над полем поиска. */}
      {!typing && (recent.data?.length ?? 0) > 0 && (
        <Animated.View entering={FadeIn.duration(150)} style={styles.strip}>
          <Text style={[type.caption1, sheetStyles.secondary, styles.stripLabel]}>ПИСАЛИ TAI — НЕТ В БАЗЕ</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.stripRow}>
            {(recent.data ?? []).slice(0, NEWCOMER_STRIP).map((n) => (
              <Pressable
                key={n.tgId}
                onPress={() => pickNewcomer(n)}
                disabled={!!adding}
                style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`${n.name}, писал Tai — завести новичком`}>
                <View>
                  <Avatar name={n.name} photoUrl={null} size={44} />
                  <View style={styles.chipBadge}>
                    {adding === n.tgId ? <ActivityIndicator size="small" color="white" /> : <SymbolView name="paperplane.fill" size={9} tintColor="white" />}
                  </View>
                </View>
                <Text style={[type.caption1, styles.chipName]} numberOfLines={1} maxFontSizeMultiplier={FONT_SCALE_MAX.compact}>
                  {n.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </Animated.View>
      )}

      {typing && (
        <Animated.View entering={FadeIn.duration(150)}>
          <GlassCard>
          {hubPerson && !waiting ? (
            <Pressable
              style={({ pressed }) => [styles.resultRow, pressed && sheetStyles.pressedRow]}
              onPress={() => pickHubPerson(hubPerson)}
              disabled={!!adding}
              accessibilityRole="button"
              accessibilityLabel={`${hubPerson.nickname}, есть в MafHUB — добавить в клуб`}>
              <Avatar name={hubPerson.nickname} photoUrl={hubPerson.photoUrl} size={40} />
              <View style={styles.flex}>
                <Text style={[type.body, styles.playerName]} numberOfLines={1}>
                  {hubPerson.nickname}
                </Text>
                <Text style={[type.footnote, sheetStyles.secondary]} numberOfLines={1}>
                  {hubPerson.homeClubName ? `Есть в MafHUB · ${hubPerson.homeClubName}` : 'Есть в MafHUB'}
                </Text>
              </View>
              {adding === hubPerson.accountId ? <ActivityIndicator /> : <SymbolView name="person.badge.plus" size={18} tintColor={colors.accent} />}
            </Pressable>
          ) : players.length === 0 && found.length === 0 ? (
            waiting ? (
              <View style={styles.resultState}>
                <ActivityIndicator />
                <Text style={[type.subhead, sheetStyles.secondary]}>Ищем…</Text>
              </View>
            ) : onCreate ? (
              <Pressable
                style={({ pressed }) => [styles.resultState, pressed && sheetStyles.pressedRow]}
                onPress={() => onCreate(trimmed)}
                accessibilityRole="button">
                <SymbolView name="person.badge.plus" size={18} tintColor={colors.accent} />
                <Text style={[type.subhead, styles.createText]} numberOfLines={1}>
                  {search.isError ? 'Поиск не удался — создать клиента' : `Не нашли. Создать «${trimmed}»`}
                </Text>
              </Pressable>
            ) : (
              <View style={styles.resultState}>
                <Text style={[type.subhead, sheetStyles.secondary]}>{search.isError ? 'Поиск не удался' : 'Никого не нашли'}</Text>
              </View>
            )
          ) : (
            <ScrollView style={styles.results} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {players.map((player, index) => (
                <View key={player.id}>
                  {index > 0 && <View style={[sheetStyles.separator, styles.resultSeparator]} />}
                  <Pressable
                    style={({ pressed }) => [styles.resultRow, pressed && sheetStyles.pressedRow]}
                    onPress={() => onPlayer(player)}
                    accessibilityRole="button"
                    accessibilityLabel={player.nickname}>
                    <Avatar name={player.nickname} photoUrl={player.photoUrl} size={40} />
                    <View style={styles.flex}>
                      <Text style={[type.body, styles.playerName]} numberOfLines={1}>
                        {player.nickname}
                      </Text>
                      <Text style={[type.footnote, sheetStyles.secondary]} numberOfLines={1}>
                        {TIER_LABEL[player.clientTier] ?? player.clientTier}
                      </Text>
                    </View>
                    <BalanceChips balance={player.balance} bonusPoints={player.bonusPoints} />
                  </Pressable>
                </View>
              ))}
              {found.length > 0 && (
                <Text style={[type.caption1, sheetStyles.secondary, styles.groupLabel]}>ПИСАЛИ TAI · НЕТ В БАЗЕ</Text>
              )}
              {found.map((n) => (
                <Pressable
                  key={n.tgId}
                  style={({ pressed }) => [styles.resultRow, pressed && sheetStyles.pressedRow]}
                  onPress={() => pickNewcomer(n)}
                  disabled={!!adding}
                  accessibilityRole="button"
                  accessibilityLabel={`${n.name}, из Telegram`}>
                  <Avatar name={n.name} photoUrl={null} size={40} />
                  <View style={styles.flex}>
                    <Text style={[type.body, styles.playerName]} numberOfLines={1}>
                      {n.name}
                    </Text>
                    <Text style={[type.footnote, sheetStyles.secondary]} numberOfLines={1}>
                      {n.username ? `@${n.username} · новичок из Telegram` : 'Новичок из Telegram'}
                    </Text>
                  </View>
                  {adding === n.tgId ? <ActivityIndicator /> : <SymbolView name="paperplane.fill" size={15} tintColor={TELEGRAM} />}
                </Pressable>
              ))}
            </ScrollView>
          )}
          </GlassCard>
        </Animated.View>
      )}
    </View>
  );
}

/** Карточка выбранного игрока: аватар, ник, статус, депозит и бонусы. */
export function PlayerCard({
  player,
  caption,
}: {
  player: Pick<PlayerSearchItem, 'nickname' | 'clientTier' | 'balance' | 'bonusPoints' | 'photoUrl'>;
  caption?: string;
}) {
  return (
    <GlassCard style={styles.playerCard}>
      <Avatar name={player.nickname} photoUrl={player.photoUrl} size={44} />
      <View style={styles.flex}>
        <Text style={[type.headline, sheetStyles.label]} numberOfLines={1}>
          {player.nickname}
        </Text>
        <Text style={[type.subhead, sheetStyles.secondary]} numberOfLines={1}>
          {caption ?? TIER_LABEL[player.clientTier] ?? player.clientTier}
        </Text>
      </View>
      <BalanceChips balance={player.balance} bonusPoints={player.bonusPoints} />
    </GlassCard>
  );
}

/** Выбор тарифа: предвыбор по статусу игрока, как в веб-кассе; повторное нажатие снимает выбор. */
export function useTariffChoice(clientTier: string) {
  const tariffs = useTariffs();
  const list = sortTariffs(tariffs.data ?? []);
  /** undefined — кассир ещё не выбирал (действует предвыбор); null — «Без тарифа». */
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const selectedId = picked !== undefined ? picked : tariffs.data ? preselectTariff(tariffs.data, clientTier) : undefined;

  return {
    list,
    isLoading: tariffs.isLoading,
    selectedId,
    /** Тариф к добавлению; null — без тарифа. */
    selectedTariff: list.find((t) => t.id === selectedId) ?? null,
    ready: selectedId !== undefined,
    choose: (id: string | null) => {
      haptic.selection();
      setPicked(selectedId === id ? null : id);
    },
  };
}

function tariffColor(tariff: Tariff, index: number): string {
  return /^#[0-9a-f]{6}$/i.test(tariff.color ?? '') ? tariff.color : PALETTE[index % PALETTE.length]!;
}

type Cell = { kind: 'tariff'; tariff: Tariff; color: string } | { kind: 'none' };

/**
 * Раскладка сетки — ровная, «Без тарифа» последней плиткой. Раньше первый ряд был из
 * трёх, дальше по два: при семи тарифах выходило 3 + 2 + 2 + 1 — плитки разной ширины
 * и одинокая «Без тарифа» в половину ряда. Теперь колонок три, если плитки делятся на
 * три ряда поровну, иначе две; нечётная последняя плитка растягивается на весь ряд.
 */
function tariffRows(list: Tariff[]): Cell[][] {
  const cells: Cell[] = [...list.map((tariff, index): Cell => ({ kind: 'tariff', tariff, color: tariffColor(tariff, index) })), { kind: 'none' }];
  const columns = cells.length % 3 === 0 ? 3 : 2;
  const rows: Cell[][] = [];
  for (let i = 0; i < cells.length; i += columns) rows.push(cells.slice(i, i + columns));
  return rows;
}

/** Название тарифа в плитке: в одну строку, на узкой плитке ужимается, а не режется до «Рези…». */
const TILE_NAME_FIT = { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.75, maxFontSizeMultiplier: FONT_SCALE_MAX.compact } as const;

export function TariffGrid({
  choice,
  noTariffCaption = 'Открыть счёт без добавления позиции',
}: {
  choice: ReturnType<typeof useTariffChoice>;
  noTariffCaption?: string;
}) {
  if (choice.isLoading) return <ActivityIndicator style={styles.loading} />;

  const rows = tariffRows(choice.list);

  return (
    <View style={styles.grid}>
      {rows.map((row, r) => (
        <View key={row.map((cell) => (cell.kind === 'tariff' ? cell.tariff.id : 'none')).join()} style={styles.gridRow}>
          {row.map((cell) => {
            if (cell.kind === 'none') {
              const isSelected = choice.selectedId === null;
              return (
                <Pressable
                  key="none"
                  onPress={() => choice.choose(null)}
                  style={styles.flex}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel="Без тарифа"
                  accessibilityHint={noTariffCaption}>
                  <GlassView isInteractive tintColor={isSelected ? 'rgba(142,142,147,0.35)' : undefined} style={styles.tariffTile}>
                    <Text style={[type.subhead, styles.tariffName]} {...TILE_NAME_FIT}>
                      Без тарифа
                    </Text>
                    <Text style={[type.caption2, sheetStyles.secondary, styles.noTariffCaption]} numberOfLines={2}>
                      {noTariffCaption}
                    </Text>
                    {isSelected && (
                      <View style={styles.tileCheck}>
                        <SymbolView name="checkmark.circle.fill" size={16} tintColor={colors.secondaryLabel} />
                      </View>
                    )}
                  </GlassView>
                </Pressable>
              );
            }
            const { tariff, color } = cell;
            const isSelected = choice.selectedId === tariff.id;
            return (
              <Pressable
                key={tariff.id}
                onPress={() => choice.choose(tariff.id)}
                style={styles.flex}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${tariff.name}, ${formatMoney(tariff.price)}`}>
                <GlassView isInteractive tintColor={isSelected ? `${color}59` : undefined} style={styles.tariffTile}>
                  <Text style={[type.subhead, styles.tariffName]} {...TILE_NAME_FIT}>
                    {tariff.name}
                  </Text>
                  <Text
                    style={[type.headline, type.amount, isSelected ? styles.label : { color }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                    maxFontSizeMultiplier={FONT_SCALE_MAX.compact}>
                    {formatMoney(tariff.price)}
                  </Text>
                  {isSelected && (
                    <View style={styles.tileCheck}>
                      <SymbolView name="checkmark.circle.fill" size={16} tintColor={color} />
                    </View>
                  )}
                </GlassView>
              </Pressable>
            );
          })}
          {r > 0 && row.length === 1 && <View style={styles.flex} />}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  loading: { paddingVertical: space.xxl },
  pressed: { opacity: 0.7, transform: [{ scale: 0.97 }] },

  label: { color: colors.label },
  searchBlock: { flexDirection: 'column-reverse', gap: space.md },
  searchField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 46,
    paddingHorizontal: space.lg,
    borderRadius: 23,
  },
  searchInput: { flex: 1, color: colors.label, minHeight: 44 },
  resultState: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, minHeight: 52 },
  createText: { flex: 1, color: colors.accent, fontWeight: '600' },
  // Высоты строк — минимальные: с крупным текстом строки растут, а не обрезают ник и баланс.
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.sm, minHeight: RESULT_ROW_HEIGHT },
  resultSeparator: { marginLeft: 64 },
  // В шторке «по содержимому» ScrollView не должен сжиматься: его высота входит в высоту шторки.
  results: { maxHeight: RESULT_ROW_HEIGHT * 3.5, flexShrink: 0 },
  playerName: { color: colors.label, fontWeight: '600' },
  groupLabel: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xs, fontWeight: '600' },
  strip: { gap: space.xs },
  stripLabel: { paddingHorizontal: space.xs, fontWeight: '600' },
  stripRow: { gap: space.md, paddingHorizontal: space.xs },
  chip: { width: CHIP_WIDTH, alignItems: 'center', gap: 4 },
  chipName: { color: colors.label, textAlign: 'center' },
  chipBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TELEGRAM,
    borderWidth: 2,
    borderColor: colors.sheetBackground,
  },

  playerCard: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  grid: { gap: 10 },
  gridRow: { flexDirection: 'row', gap: 10 },
  tariffTile: {
    minHeight: 70,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: space.sm,
    paddingVertical: 10,
    borderRadius: 20,
    borderCurve: 'continuous',
  },
  tariffName: { color: colors.label, fontWeight: '600' },
  tileCheck: { position: 'absolute', top: 6, right: 6 },
  noTariffCaption: { textAlign: 'center' },
});
