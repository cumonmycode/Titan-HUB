// Три вкладки: Главная (карта, депозит, взносы и общая лента событий клуба), История
// (только операции) и Профиль. Оплата — шторка с плиток на главной.
//
// iOS — системный таб-бар (UITabBarController): на iOS 26 это Liquid Glass, который
// сворачивается при прокрутке вниз; выбранная вкладка — в цвет карты клиента.
// Android — плавающая капсула на RN (components/tab-bar.tsx).
import { Tabs } from 'expo-router/tabs';
import { NativeTabs } from 'expo-router/unstable-native-tabs';

import { sfSymbol } from '@/components/icon';
import { TabBar } from '@/components/tab-bar';
import { backdropFor, useCardTheme } from '@/lib/card-style';
import { colors, IS_IOS } from '@/lib/theme';

export default function TabsLayout() {
  const theme = useCardTheme();
  const backdrop = backdropFor(theme);
  if (!IS_IOS) return <AndroidTabs />;

  return (
    <NativeTabs
      tintColor={theme.soft}
      iconColor={{ default: colors.textSecondary, selected: theme.soft }}
      minimizeBehavior="onScrollDown"
    >
      <NativeTabs.Trigger name="(home)" contentStyle={backdrop}>
        <NativeTabs.Trigger.Icon sf={sfSymbol('wallet')} />
        <NativeTabs.Trigger.Label>Главная</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="history" contentStyle={backdrop}>
        <NativeTabs.Trigger.Icon sf={sfSymbol('history')} />
        <NativeTabs.Trigger.Label>История</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="profile" contentStyle={backdrop}>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} />
        <NativeTabs.Trigger.Label>Профиль</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

function AndroidTabs() {
  const backdrop = backdropFor(useCardTheme());
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: backdrop, animation: 'shift' }}
    >
      <Tabs.Screen name="(home)" options={{ title: 'Главная' }} />
      <Tabs.Screen name="history" options={{ title: 'История' }} />
      <Tabs.Screen name="profile" options={{ title: 'Профиль' }} />
    </Tabs>
  );
}
