// «Добрый вечер! Кто за столом?» (доска Tablet): QR для входа гостя через My HUB.
// Меню открыто и без входа — вход только добавляет имя и любимое.
import { Image } from 'expo-image';
import { Smartphone } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { useSession } from '@/data/session';
import { useMinute } from '@/lib/use-now';
import { Glass } from '@/ui/glass';
import { Icon } from '@/ui/icon';
import { T } from '@/ui/text';
import { color } from '@/ui/tokens';

import { useGuestTicket, type TableGuest } from './table-guests';

function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Доброе утро!';
  if (hour >= 12 && hour < 17) return 'Добрый день!';
  return 'Добрый вечер!';
}

export function WhoAtTable({ portrait, guests }: { portrait: boolean; guests: TableGuest[] }) {
  const space = useSession((s) => s.space?.name ?? '');
  const club = useSession((s) => s.club?.name ?? '');
  const now = useMinute();
  const { qrDataUrl } = useGuestTicket(true);
  const someone = guests.length > 0;
  return (
    <Glass kind="panel" style={[styles.panel, portrait && styles.panelPortrait]}>
      <View style={[styles.text, portrait && { alignItems: 'center' }]}>
        <T variant="overline" tone="secondary">{[space, club].filter(Boolean).join(' · ').toUpperCase()}</T>
        <T variant="title" style={[styles.title, portrait && { textAlign: 'center' }]}>
          {someone ? 'Кто ещё за столом?' : greeting(now.getHours())}
        </T>
        {someone ? null : <T variant="title" tone="accent" style={[styles.title, portrait && { textAlign: 'center' }]}>Кто за столом?</T>}
        <T variant="body" tone="secondary" style={[styles.body, portrait && { textAlign: 'center' }]}>
          Сканируйте — откроется My HUB, и планшет вас узнает и подскажет любимое. Меню открыто и без входа.
        </T>
        <View style={styles.note}>
          <Icon as={Smartphone} size={16} tone={color.textTertiary} />
          <T variant="small" tone="tertiary">Бонусы и баланс — только в My HUB на вашем телефоне</T>
        </View>
      </View>
      <View style={styles.qrWrap}>
        {qrDataUrl ? (
          <Animated.View key={qrDataUrl} entering={FadeIn.duration(200)}>
            <Image source={{ uri: qrDataUrl }} style={styles.qr} contentFit="contain" accessibilityLabel="QR для входа через My HUB" />
          </Animated.View>
        ) : (
          <View style={[styles.qr, styles.qrWait]} />
        )}
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, minHeight: 0, flexDirection: 'row', alignItems: 'center', gap: 40, paddingHorizontal: 56, paddingVertical: 28 },
  panelPortrait: { flexDirection: 'column', justifyContent: 'center', paddingHorizontal: 28 },
  text: { flex: 1, gap: 10, maxWidth: 620 },
  title: { fontSize: 40, lineHeight: 46 },
  body: { fontSize: 18, lineHeight: 26, marginTop: 6 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  qrWrap: { padding: 10, borderRadius: 26, borderWidth: 3, borderColor: '#D8B4FE', backgroundColor: '#FFFFFF' },
  qr: { width: 232, height: 232 },
  qrWait: { backgroundColor: color.glassInset, borderRadius: 16 },
});
