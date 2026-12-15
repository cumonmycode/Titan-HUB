// Выбор клуба в анкете регистрации: заявка уйдёт в выбранный клуб, и подтверждать её будет
// его персонал. Показывается, только когда клубов больше одного.
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/tap';
import { Divider, Surface } from '@/components/ui';
import type { AppClub } from '@/lib/club';
import { colors, radius, space, type } from '@/lib/theme';

interface ClubPickerProps {
  clubs: AppClub[];
  /** host выбранного клуба. */
  selected: string | null;
  onSelect: (club: AppClub) => void;
}

export function ClubPicker({ clubs, selected, onSelect }: ClubPickerProps) {
  if (clubs.length < 2) return null;
  return (
    <View style={styles.block}>
      <Text style={styles.label}>КЛУБ</Text>
      <Surface style={styles.group}>
        {clubs.map((club, index) => {
          const active = club.host === selected;
          return (
            <View key={club.id}>
              {index > 0 && <Divider inset={space.lg} />}
              <Tap onPress={() => onSelect(club)} scaleTo={0.98} style={styles.row}
                accessibilityRole="radio" accessibilityState={{ selected: active }} accessibilityLabel={club.name}>
                <Text style={[styles.name, active && styles.nameActive]} numberOfLines={1}>{club.name}</Text>
                {active ? <Icon name="check" size={18} color={colors.violetLight} weight="bold" /> : null}
              </Tap>
            </View>
          );
        })}
      </Surface>
      <Text style={styles.hint}>Заявку подтвердит выбранный клуб. Играть можно в любом клубе MafHUB.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginBottom: space.lg },
  label: { ...StyleSheet.flatten(type.caption), marginHorizontal: space.lg, marginBottom: space.sm },
  group: { borderRadius: radius.card, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, minHeight: 48, gap: space.md },
  name: { flex: 1, color: colors.text, fontSize: 16 },
  nameActive: { fontWeight: '600' },
  hint: { ...StyleSheet.flatten(type.caption), marginTop: space.sm, marginHorizontal: space.lg },
});
