import { SQLiteProvider } from 'expo-sqlite';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { Suspense, useEffect } from 'react';
import { ActivityIndicator, useColorScheme, View } from 'react-native';

import { Palette } from '@/constants/theme';
import { migrate } from '@/db/migrations';
import type { Db } from '@/db/types';
import { AppServicesProvider, useApp } from '@/services/AppServices';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Navigator() {
  const scheme = useColorScheme();
  const p = scheme === 'dark' ? Palette.dark : Palette.light;
  const { ready } = useApp();

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: { ...base.colors, background: p.background, card: p.card, text: p.text, border: p.border, primary: p.accent },
  };

  return (
    <ThemeProvider value={theme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: p.background },
          headerTintColor: p.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: p.background },
        }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="task/[id]" options={{ title: 'Task', presentation: 'modal' }} />
        <Stack.Screen name="tasks" options={{ title: 'All tasks' }} />
        <Stack.Screen name="categories" options={{ title: 'Categories' }} />
        <Stack.Screen name="site/[id]" options={{ title: 'Blocked website', presentation: 'modal' }} />
      </Stack>
    </ThemeProvider>
  );
}

function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator />
    </View>
  );
}

export default function RootLayout() {
  return (
    <Suspense fallback={<Loading />}>
      <SQLiteProvider databaseName="routine.db" onInit={(db) => migrate(db as unknown as Db)} useSuspense>
        <AppServicesProvider>
          <Navigator />
        </AppServicesProvider>
      </SQLiteProvider>
    </Suspense>
  );
}
