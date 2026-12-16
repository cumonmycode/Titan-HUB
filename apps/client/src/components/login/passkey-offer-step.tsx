// После входа по паролю или через Telegram: «Входить по лицу?» — создать Passkey HUB ID.
import { StyleSheet, View } from 'react-native';

import { PillButton, TextLink } from '@/components/hub-id/buttons';
import { ErrorLine } from '@/components/hub-id/field';
import { HubScreen, HubTitle } from '@/components/hub-id/layout';

import { MyHubHero } from './my-hub-hero';

interface PasskeyOfferStepProps {
  busy: boolean;
  error: string | null;
  onCreate: () => void;
  onSkip: () => void;
}

export function PasskeyOfferStep({ busy, error, onCreate, onSkip }: PasskeyOfferStepProps) {
  return (
    <HubScreen hero={<MyHubHero />} stepKey="passkey">
      <HubTitle text="Входить" accent="по лицу" size={20} center
        sub="Один ключ для My HUB, MafHUB и MafBoard — без пароля и кода из Telegram. Хранится в «Паролях» iCloud." />
      <PillButton label="Создать Passkey" icon="face" loading={busy} onPress={onCreate} />
      <ErrorLine text={error} />
      <View style={styles.footer}>
        <TextLink label="Не сейчас" muted onPress={onSkip} />
      </View>
    </HubScreen>
  );
}

const styles = StyleSheet.create({
  footer: { marginTop: 4, alignItems: 'center' },
});
