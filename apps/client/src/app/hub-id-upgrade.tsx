import { router } from 'expo-router';

import { HubIdUpgrade } from '@/components/hub-id-upgrade';
import { HUB_ID_PAGE_URL } from '@/lib/hub-id';
import { useWallet } from '@/lib/queries';
import { snoozeUpgrade } from '@/lib/upgrade-offer';

/** «Один HUB ID» поверх кошелька после старого входа (lib/upgrade-offer). */
export default function HubIdUpgradeScreen() {
  const { data: wallet } = useWallet();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <HubIdUpgrade
      nickname={wallet?.profile?.nickname ?? null}
      clubName={wallet?.club?.name ?? 'клубе'}
      hubIdPage={HUB_ID_PAGE_URL}
      onLater={() => { void snoozeUpgrade(); close(); }}
      onClose={close}
    />
  );
}
