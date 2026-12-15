// «Привет, Kai!» и любимое из прошлых заказов (доска Tablet, «Гость за столом»).
// Только имя и любимое: бонусы и баланс на общем экране не показываем.
import { Image } from 'expo-image';
import { Heart, Smartphone } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Icon } from '@/ui/icon';
import { T } from '@/ui/text';
import { color } from '@/ui/tokens';

import type { TableGuest } from './table-guests';

const MAX_FAVORITES = 4;

function Avatar({ guest, size }: { guest: TableGuest; size: number }) {
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      {guest.photoUrl ? (
        <Image source={{ uri: guest.photoUrl }} style={{ width: size - 6, height: size - 6, borderRadius: (size - 6) / 2 }} contentFit="cover" />
      ) : (
        <T variant="heading" style={{ fontSize: size * 0.4 }}>{guest.nickname.trim().charAt(0).toUpperCase() || '?'}</T>
      )}
    </View>
  );
}

export function GuestStrip({ guests }: { guests: TableGuest[] }) {
  if (guests.length === 0) return null;
  const [first, ...rest] = guests;
  const others = rest.length ? ` и ещё ${rest.length}` : '';
  const favorites = [...new Set(guests.flatMap((g) => g.favorites))].slice(0, MAX_FAVORITES);
  return (
    <Animated.View entering={FadeIn.duration(200)} style={styles.strip}>
      <View style={styles.faces}>
        {guests.slice(0, 3).map((g, i) => (
          <View key={`${g.nickname}-${g.since}`} style={i ? { marginLeft: -14 } : null}><Avatar guest={g} size={52} /></View>
        ))}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T variant="heading" numberOfLines={1}>
          Привет, <T variant="heading" tone="accent">{first!.nickname}</T>{others}!
        </T>
        {favorites.length ? (
          <View style={styles.favs}>
            <Icon as={Heart} size={14} tone={color.accentSoft} />
            <T variant="caption" tone="secondary" numberOfLines={1}>Ваше любимое: {favorites.join(' · ')}</T>
          </View>
        ) : null}
      </View>
      <View style={styles.pill}>
        <Icon as={Smartphone} size={14} tone={color.textSecondary} />
        <T variant="small" tone="secondary">бонусы — в My HUB</T>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  faces: { flexDirection: 'row' },
  avatar: {
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#1A1230',
    borderWidth: 3, borderColor: '#C4B5FD',
  },
  favs: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 17,
    backgroundColor: color.glassControl, borderWidth: 1, borderColor: color.border,
  },
});
