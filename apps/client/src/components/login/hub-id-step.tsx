// Вход через HUB ID: номер уже введён, здесь — пароль HUB ID.
import { Linking, StyleSheet, Text, TextInput } from 'react-native';

import { GlassButton } from '@/components/glass';
import { Surface } from '@/components/ui';
import { displayPhone } from '@/lib/format';
import { HUB_ID_PAGE_URL } from '@/lib/hub-id';
import { colors, radius, space } from '@/lib/theme';

import { OnboardingLayout } from './onboarding-layout';

interface HubIdStepProps {
  digits: string;
  password: string;
  onChangePassword: (password: string) => void;
  busy: boolean;
  error: string | null;
  /** Профиль клуба нужно связать в боте — ссылка на него. */
  linkUrl: string | null;
  onSubmit: () => void;
  onBack: () => void;
}

export function HubIdStep({ digits, password, onChangePassword, busy, error, linkUrl, onSubmit, onBack }: HubIdStepProps) {
  return (
    <OnboardingLayout
      onBack={onBack}
      title="Пароль HUB ID"
      subtitle={`${displayPhone(digits)} — один вход для HUB, приложений клуба и MafBoard.`}
      footer={<GlassButton title="Войти" loading={busy} disabled={!password} onPress={onSubmit} />}
    >
      <Surface style={styles.group}>
        <TextInput
          style={styles.input}
          value={password}
          onChangeText={onChangePassword}
          placeholder="Пароль"
          placeholderTextColor={colors.textMuted}
          secureTextEntry
          textContentType="password"
          autoComplete="password"
          autoFocus
          returnKeyType="go"
          onSubmitEditing={onSubmit}
          selectionColor={colors.violet}
          cursorColor={colors.violet}
          keyboardAppearance="dark"
          accessibilityLabel="Пароль HUB ID"
        />
      </Surface>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {linkUrl ? (
        <Text style={styles.link} onPress={() => void Linking.openURL(linkUrl)} accessibilityRole="link">Связать профиль в Telegram</Text>
      ) : null}
      <Text style={styles.link} onPress={() => void Linking.openURL(HUB_ID_PAGE_URL)} accessibilityRole="link">
        Нет HUB ID или забыли пароль
      </Text>
    </OnboardingLayout>
  );
}

const styles = StyleSheet.create({
  group: { marginTop: space.xxl, borderRadius: radius.card, overflow: 'hidden' },
  input: { color: colors.text, fontSize: 18, fontWeight: '600', paddingHorizontal: space.lg, minHeight: 56 },
  error: { color: colors.red, fontSize: 13, textAlign: 'center', marginTop: space.md },
  link: { color: colors.violetLight, fontSize: 15, fontWeight: '600', textAlign: 'center', marginTop: space.lg },
});
