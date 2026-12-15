import { router } from 'expo-router';

import { HubIdUpgrade } from '@/components/hub-id-upgrade';
import { hostOrigin, useSession } from '@/lib/session';
import { snoozeUpgrade } from '@/lib/upgrade-offer';

/** «Один HUB ID» поверх кассы после старого входа (lib/upgrade-offer). */
export default function HubIdUpgradeScreen() {
  const club = useSession((s) => s.club);
  const user = useSession((s) => s.user);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/pos'));
  return (
    <HubIdUpgrade
      nickname={user?.nickname ?? null}
      clubName={club?.name ?? 'клубе'}
      hubIdPage={`${hostOrigin(club?.host ?? 'mafhub.pro')}/api/hub-id?contour=mafhub`}
      onLater={() => { void snoozeUpgrade(); close(); }}
      onClose={close}
    />
  );
}
