import {
  PublicSans_400Regular,
  PublicSans_500Medium,
  PublicSans_600SemiBold,
  PublicSans_700Bold,
  useFonts,
} from '@expo-google-fonts/public-sans';
import { Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { navTheme } from '@/components/ui';
import { migrate } from '@/db/repo';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { dataChanged } from '@/lib/data';
import { onIncomingSms, syncSms } from '@/lib/sms';

SplashScreen.preventAutoHideAsync();

// Pulls SMS in on launch, when the app comes back to the foreground, and when a new SMS arrives while open.
function SmsSync() {
  const db = useSQLiteContext();
  useEffect(() => {
    const run = () =>
      syncSms(db)
        .catch((e) => console.warn('SMS sync failed', e))
        .finally(dataChanged);
    run();
    const app = AppState.addEventListener('change', (s) => s === 'active' && run());
    const off = onIncomingSms(run);
    return () => {
      app.remove();
      off();
    };
  }, [db]);
  return null;
}

export default function RootLayout() {
  const dark = useColorScheme() === 'dark';
  const t = useTheme();
  const [loaded, error] = useFonts({ PublicSans_400Regular, PublicSans_500Medium, PublicSans_600SemiBold, PublicSans_700Bold });
  const ready = loaded || !!error; // a missing font falls back to the system font rather than blocking the app

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  return (
    <ThemeProvider value={navTheme(t, dark)}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <SQLiteProvider databaseName="smoneys.db" onInit={migrate}>
        <SmsSync />
        <Stack screenOptions={{ headerShadowVisible: false, contentStyle: { backgroundColor: t.page } }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="transaction/[id]" options={{ title: 'Transaction', presentation: 'modal' }} />
          <Stack.Screen name="add" options={{ title: 'New transaction', presentation: 'modal' }} />
        </Stack>
      </SQLiteProvider>
    </ThemeProvider>
  );
}
