import { useEffect, useState } from 'react';
import { Alert } from 'react-native';

import { DeviceSetup } from '@/components/device-setup';
import { HubIdLogin, type Authorized } from '@/components/hub-id-login';
import { isTablet, useDevice } from '@/lib/device';
import { hostOrigin, useSession } from '@/lib/session';

/**
 * Вход в MafHUB на устройстве — через HUB ID (номер и пароль или Telegram) или
 * по-старому через Tai. Дальше — только недостающее (доска Pin): на iPad «Чей это iPad?»,
 * нет PIN (или «Забыли PIN?») — придумать его. Потом касса открывается по Face ID или PIN.
 */
export default function LoginScreen() {
  const club = useSession((s) => s.club);
  const pinReset = useDevice((s) => s.pinReset);
  const [pending, setPending] = useState<Authorized | null>(null);

  useEffect(() => {
    void useDevice.getState().hydrate(club?.host ?? null);
  }, [club?.host]);

  const enter = async (a: Authorized) => {
    await useDevice.getState().remember(a.user);
    useDevice.getState().setPinReset(false);
    await useSession.getState().signIn(a.token, a.user);
  };

  const authorized = async (a: Authorized) => {
    const needsMode = isTablet() && useDevice.getState().mode === null;
    if (a.hasPin && !useDevice.getState().pinReset && !needsMode) await enter(a);
    else setPending(a);
  };

  const changeClub = () => {
    Alert.alert('Сменить клуб?', `Сейчас выбран ${club?.name ?? 'клуб'} (${club?.host}).`, [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Сменить', onPress: () => void useSession.getState().forgetClub() },
    ]);
  };

  if (pending) {
    return (
      <DeviceSetup
        key={pending.user.id}
        token={pending.token}
        user={pending.user}
        clubName={club?.name ?? 'MafHUB'}
        needsPin={!pending.hasPin || pinReset}
        reset={pinReset && pending.hasPin}
        onFinish={() => void enter(pending)}
        onCancel={() => setPending(null)}
      />
    );
  }

  return (
    <HubIdLogin
      clubName={club?.name ?? 'MafHUB'}
      hubIdPage={`${hostOrigin(club?.host ?? 'mafhub.pro')}/api/hub-id?contour=mafhub`}
      onAuthorized={authorized}
      onChangeClub={changeClub}
    />
  );
}
