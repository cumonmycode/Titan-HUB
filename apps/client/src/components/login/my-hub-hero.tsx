// Верх экранов входа My HUB (доска Apps): парящий значок и «My HUB».
// «Назад» — в левом верхнем углу, поверх шёлка.
import { GlassIconButton } from '@/components/glass';
import { FloatingLogo, HubTitle } from '@/components/hub-id/layout';

const LOGO = require('../../../assets/images/hub-id/myhub-logo.png');

export function MyHubHero({ sub = 'Карта клуба, бонусы и вечера' }: { sub?: string }) {
  return (
    <>
      <FloatingLogo source={LOGO} size={76} radius={20} />
      <HubTitle text="My" accent="HUB" sub={sub} size={28} center />
    </>
  );
}

export function BackCorner({ onBack }: { onBack: () => void }) {
  return <GlassIconButton icon="back" label="Назад" size={40} onPress={onBack} />;
}
