// Вход через HUB ID: номер уже введён на первом экране, здесь — пароль HUB ID.
import { Linking, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { PillButton, TextLink } from '@/components/hub-id/buttons';
import { ErrorLine, HubField, useShake } from '@/components/hub-id/field';
import { HubScreen, HubTitle } from '@/components/hub-id/layout';
import { displayPhone } from '@/lib/format';
import { HUB_ID_PAGE_URL } from '@/lib/hub-id';

import { BackCorner, MyHubHero } from './my-hub-hero';

interface HubIdStepProps {
  digits: string;
  password: string;
  onChangePassword: (password: string) => void;
  busy: boolean;
  error: string | null;
  /** Профиль клуба нужно связать в боте — ссылка на него. */
  linkUrl: string | null;
  shakeKey: number;
  onSubmit: () => void;
  onBack: () => void;
}

export function HubIdStep({ digits, password, onChangePassword, busy, error, linkUrl, shakeKey, onSubmit, onBack }: HubIdStepProps) {
  const shake = useShake(shakeKey);
  return (
    <HubScreen hero={<MyHubHero />} stepKey="hubid" corner={<BackCorner onBack={onBack} />}>
      <HubTitle text="Пароль" accent="HUB ID" size={20} sub={`${displayPhone(digits)} — один вход для My HUB, клуба и MafBoard`} />
      <Animated.View style={shake}>
        <HubField
          label="Пароль"
          icon="lock"
          value={password}
          onChangeText={onChangePassword}
          placeholder="Пароль HUB ID"
          secureTextEntry
          textContentType="password"
          autoComplete="password"
          autoFocus
          returnKeyType="go"
          onSubmitEditing={onSubmit}
          invalid={!!error}
        />
      </Animated.View>
      <ErrorLine text={error} />
      {linkUrl ? <TextLink label="Связать профиль в Telegram" onPress={() => void Linking.openURL(linkUrl)} /> : null}
      <PillButton label="Войти" arrow loading={busy} disabled={!password} onPress={onSubmit} />
      <View style={styles.footer}>
        <TextLink label="Нет HUB ID или забыли пароль" onPress={() => void Linking.openURL(HUB_ID_PAGE_URL)} />
      </View>
    </HubScreen>
  );
}

const styles = StyleSheet.create({
  footer: { marginTop: 4 },
});
