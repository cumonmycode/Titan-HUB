// «История» — только операции: вечера с чеками, пополнения, списания, возвраты и бонусы,
// по дням, с догрузкой при прокрутке. Новостей клуба здесь нет — они в ленте главной.
// Записи те же, что на главной (components/timeline), и открываются теми же шторками.
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';

import { GlassButton } from '@/components/glass';
import { ScreenTitle, useTabScrollProps } from '@/components/screen';
import { Segmented } from '@/components/segmented';
import { TimelineDayBlock } from '@/components/timeline';
import { EmptyState, Skeleton } from '@/components/ui';
import { errorText } from '@/lib/api';
import { useCardTheme } from '@/lib/card-style';
import { type FeedKind, useFeed } from '@/lib/queries';
import { MAX_WIDTH, radius, space } from '@/lib/theme';
import { groupTimeline, operationEntries } from '@/lib/timeline';

type Filter = 'all' | 'evenings' | 'money' | 'bonus';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Всё' },
  { key: 'evenings', label: 'Вечера' },
  { key: 'money', label: 'Деньги' },
  { key: 'bonus', label: 'Бонусы' },
];

/** Вечера — это чеки из общей ленты (бонусы нужны, чтобы собрать их в карточку вечера). */
const FEED_KIND: Record<Filter, FeedKind> = { all: 'all', evenings: 'all', money: 'money', bonus: 'bonus' };

const EMPTY: Record<Filter, string> = {
  all: 'Операций пока нет',
  evenings: 'Вечеров с чеком пока нет',
  money: 'Операций с деньгами пока нет',
  bonus: 'Бонусов пока нет',
};

export default function HistoryScreen() {
  const theme = useCardTheme();
  const [filter, setFilter] = useState<Filter>('all');
  const feed = useFeed(FEED_KIND[filter]);
  const scroll = useTabScrollProps(() => feed.refetch());
  const days = useMemo(() => {
    const entries = operationEntries(feed.data?.pages.flatMap((p) => p.items) ?? []);
    return groupTimeline(filter === 'evenings' ? entries.filter((e) => e.kind === 'check') : entries);
  }, [feed.data, filter]);

  const loadMore = () => {
    if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
  };
  // «Вечера» — фильтр на телефоне: если на загруженных страницах чеков нет, листаем дальше сами.
  const searchFurther = useEffectEvent(loadMore);
  useEffect(() => {
    if (filter === 'evenings' && days.length === 0 && feed.data) searchFurther();
  }, [filter, days.length, feed.data]);

  return (
    <FlatList
      {...scroll}
      data={days}
      keyExtractor={(d) => d.key}
      ListHeaderComponent={
        <View style={styles.column}>
          <ScreenTitle title="История" subtitle="Вечера, оплаты, пополнения и бонусы" />
          <Segmented options={FILTERS} value={filter} onChange={setFilter} />
          {feed.isLoading ? (
            <View style={styles.loading}>
              {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} height={72} rounded={radius.tile} />)}
            </View>
          ) : null}
        </View>
      }
      renderItem={({ item: day }) => (
        <View style={styles.column}>
          <TimelineDayBlock day={day} />
        </View>
      )}
      onEndReachedThreshold={0.4}
      onEndReached={loadMore}
      ListEmptyComponent={
        feed.isLoading || (filter === 'evenings' && feed.hasNextPage) ? null : feed.isError ? (
          <EmptyState icon="offline" title="Не удалось загрузить" text={errorText(feed.error)}>
            <GlassButton title="Повторить" variant="secondary" onPress={() => void feed.refetch()} />
          </EmptyState>
        ) : (
          <EmptyState
            icon={filter === 'bonus' ? 'bonus' : filter === 'evenings' ? 'evenings' : 'receipt'}
            title={EMPTY[filter]}
            text="Всё, что происходит с вашим балансом в клубе, появится здесь"
          />
        )
      }
      ListFooterComponent={feed.isFetchingNextPage ? <ActivityIndicator color={theme.soft} style={styles.more} /> : null}
    />
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  loading: { gap: space.md, marginTop: space.xl },
  more: { marginVertical: space.lg },
});
