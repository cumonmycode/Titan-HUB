// «Значок приложения»: четыре варианта неоновой шляпы на разных фонах, сеткой 2×2.
// Нажатие сразу меняет значок на рабочем столе. На iOS система сама показывает
// сообщение «Значок изменён»; на Android лаунчер обновляет значок через пару секунд.
// Открывается строкой «Значок приложения» в профиле (раздел «Оформление»).
import { Image } from 'expo-image';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { SheetHeader, useCloseSheet } from '@/components/sheet';
import { Tap } from '@/components/tap';
import { useCardTheme } from '@/lib/card-style';
import { errorText } from '@/lib/api';
import { APP_ICONS, type AppIconKey, type AppIconOption, useAppIcon } from '@/lib/app-icon';
import { haptic } from '@/lib/haptics';
import { colors, GUTTER, IS_IOS, MAX_WIDTH, space, type } from '@/lib/theme';

const TILE = 120;
/** Скругление как у значков iOS (≈22,5% стороны). */
const ICON_RADIUS = TILE * 0.225;

export default function AppIconScreen() {
  const insets = useSafeAreaInsets();
  const close = useCloseSheet('/profile');
  const current = useAppIcon((s) => s.current);
  const change = useAppIcon((s) => s.change);
  const [busy, setBusy] = useState(false);

  async function pick(key: AppIconKey) {
    if (busy || key === current) return;
    setBusy(true);
    try {
      await change(key);
      haptic.success();
    } catch (e) {
      haptic.error();
      Alert.alert('Не удалось сменить значок', errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const body = (
    <View style={styles.column}>
      <View style={styles.grid}>
        {APP_ICONS.map((o) => (
          <IconTile key={o.title} option={o} selected={o.key === current} disabled={busy} onPress={() => void pick(o.key)} />
        ))}
      </View>
      <Text style={styles.hint}>
        {IS_IOS ? 'Значок на экране «Домой» сменится сразу.' : 'Значок на рабочем столе сменится через несколько секунд.'}
      </Text>
    </View>
  );
  const padding = [styles.content, { paddingBottom: insets.bottom + space.xl }];

  return (
    <View style={IS_IOS ? undefined : styles.root}>
      <SheetHeader title="Значок приложения" onClose={close} />
      {IS_IOS ? <View style={padding}>{body}</View> : <ScrollView contentContainerStyle={padding}>{body}</ScrollView>}
    </View>
  );
}

interface IconTileProps {
  option: AppIconOption;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}

function IconTile({ option, selected, disabled, onPress }: IconTileProps) {
  const soft = useCardTheme().soft;
  return (
    <Tap
      onPress={onPress}
      disabled={disabled && !selected}
      hapticOnPress={!selected}
      accessibilityRole="button"
      accessibilityLabel={`Значок «${option.title}»`}
      accessibilityState={{ selected }}
      style={styles.tile}
    >
      <View style={[styles.ring, selected && { borderColor: soft }]}>
        <Image source={option.preview} style={styles.icon} contentFit="cover" transition={0} />
      </View>
      <View style={styles.label}>
        {selected ? <Icon name="paid" size={16} color={soft} /> : null}
        <Text style={[styles.title, selected && styles.titleOn]}>{option.title}</Text>
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: GUTTER, paddingTop: space.sm },
  column: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-evenly', rowGap: space.xl },
  tile: { width: '50%', alignItems: 'center' },
  ring: { padding: 4, borderRadius: ICON_RADIUS + 4, borderWidth: 2.5, borderColor: 'transparent' },
  icon: { width: TILE, height: TILE, borderRadius: ICON_RADIUS },
  label: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.sm },
  title: { ...StyleSheet.flatten(type.headline), color: colors.textSecondary },
  titleOn: { color: colors.text },
  hint: { ...StyleSheet.flatten(type.caption), color: colors.textMuted, textAlign: 'center', marginTop: space.xxl },
});
