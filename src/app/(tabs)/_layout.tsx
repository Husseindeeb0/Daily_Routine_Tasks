import { Tabs } from 'expo-router/tabs';
import type { ColorValue } from 'react-native';

import { Icon, type IconName } from '@/components/Icon';
import { useTheme } from '@/constants/theme';

function icon(name: IconName, focusedName: IconName) {
  function TabIcon({ color, focused, size }: { color: ColorValue; focused: boolean; size: number }) {
    return <Icon name={focused ? focusedName : name} color={color as string} size={size} />;
  }
  return TabIcon;
}

export default function TabsLayout() {
  const t = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.accent,
        tabBarInactiveTintColor: t.textMuted,
        tabBarStyle: { backgroundColor: t.card, borderTopColor: t.border },
        sceneStyle: { backgroundColor: t.background },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Today', tabBarIcon: icon('check-circle-outline', 'check-circle') }} />
      <Tabs.Screen name="history" options={{ title: 'History', tabBarIcon: icon('flag-outline', 'flag-checkered') }} />
      <Tabs.Screen name="stats" options={{ title: 'Stats', tabBarIcon: icon('chart-box-outline', 'chart-box') }} />
      <Tabs.Screen name="blocker" options={{ title: 'Focus', tabBarIcon: icon('shield-check-outline', 'shield-check') }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: icon('cog-outline', 'cog') }} />
    </Tabs>
  );
}
