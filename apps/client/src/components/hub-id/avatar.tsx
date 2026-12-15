// Аватар HUB ID: буква ника в градиентном кольце (доски Pin и Upgrade).
import { StyleSheet, View } from 'react-native';

import { Text } from './text';
import { GRADIENT, HID } from './tokens';

interface HubAvatarProps {
  name: string | null | undefined;
  size?: number;
  /** Подсветка выбранной плитки. */
  glow?: boolean;
}

export function HubAvatar({ name, size = 96, glow = true }: HubAvatarProps) {
  const letter = (name ?? '').trim().charAt(0).toUpperCase() || 'H';
  const ring = Math.max(2, Math.round(size / 28));
  return (
    <View
      style={[styles.ring, glow && styles.glow, { width: size, height: size, borderRadius: size / 2, padding: ring }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.inner, { borderRadius: size / 2 }]}>
        <Text style={[styles.letter, { fontSize: size * 0.36 }]}>{letter}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { experimental_backgroundImage: GRADIENT.ring },
  glow: { boxShadow: '0 0 32px rgba(217,70,239,0.4)' },
  inner: { flex: 1, backgroundColor: HID.avatar, alignItems: 'center', justifyContent: 'center' },
  letter: { color: '#FFFFFF', fontWeight: '800' },
});
