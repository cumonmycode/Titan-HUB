// Первый экран входа My HUB (доска Apps): номер, «Продолжить», затем другие способы.
// «Продолжить» — как раньше: подтверждение у Tai в Telegram (или анкета нового гостя).
// «Пароль» — пароль HUB ID для этого номера, «Telegram» — вход HUB ID через бота без номера.
import { StyleSheet, Text } from 'react-native';
import Animated from 'react-native-reanimated';

import { ButtonPair, GlassButton, PillButton, TextLink } from '@/components/hub-id/buttons';
import { ErrorLine, HubField, useShake } from '@/components/hub-id/field';
import { HubScreen, OrDivider } from '@/components/hub-id/layout';
import { formatDigits, HID, nationalDigits } from '@/components/hub-id/tokens';

import { BackCorner, MyHubHero } from './my-hub-hero';

interface PhoneStepProps {
  /** Номер без «+7», до 10 цифр. */
  digits: string;
  onChangeDigits: (digits: string) => void;
  busy: 'phone' | 'telegram' | 'passkey' | null;
  error: string | null;
  /** Профиль клуба нужно связать в боте — ссылка на него. */
  linkUrl: string | null;
  /** Растёт при ошибке — поле вздрагивает. */
  shakeKey: number;
  onSubmit: () => void;
  onPassword: () => void;
  onTelegram: () => void;
  /** Вход ключом HUB ID; нет — кнопки нет (Android, старый iOS). */
  onPasskey?: () => void;
  onOpenLink: (url: string) => void;
  onBack: () => void;
}

export function PhoneStep(props: PhoneStepProps) {
  const { digits, onChangeDigits, busy, error, linkUrl, shakeKey, onSubmit, onPassword, onTelegram, onPasskey, onOpenLink, onBack } = props;
  const shake = useShake(shakeKey);
  return (
    <HubScreen hero={<MyHubHero />} stepKey="phone" corner={<BackCorner onBack={onBack} />}>
      <Animated.View style={shake}>
        <HubField
          label="Номер телефона"
          icon="phone"
          prefix="+7"
          value={formatDigits(digits)}
          onChangeText={(t) => onChangeDigits(nationalDigits(t))}
          placeholder="999 000-00-00"
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          returnKeyType="done"
          onSubmitEditing={onSubmit}
          invalid={!!error && digits.length < 10}
        />
      </Animated.View>
      <ErrorLine text={error} />
      {linkUrl ? <TextLink label="Связать профиль в Telegram" onPress={() => onOpenLink(linkUrl)} /> : null}
      <PillButton label="Продолжить" arrow loading={busy === 'phone'} onPress={onSubmit} />
      <OrDivider />
      <ButtonPair>
        <GlassButton label="Пароль" icon="lock" flex disabled={busy !== null} onPress={onPassword} />
        <GlassButton label="Telegram" icon="tg" telegram flex loading={busy === 'telegram'} onPress={onTelegram} />
      </ButtonPair>
      {onPasskey ? (
        <GlassButton label="Войти по Passkey" icon="face" loading={busy === 'passkey'} disabled={busy !== null && busy !== 'passkey'} onPress={onPasskey} />
      ) : null}
      <Text style={styles.hint}>«Продолжить» — подтверждение у Tai в Telegram, как раньше</Text>
    </HubScreen>
  );
}

const styles = StyleSheet.create({
  hint: { marginTop: 2, color: HID.muted, fontSize: 12.5, textAlign: 'center' },
});
