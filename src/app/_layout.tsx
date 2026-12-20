import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState, useColorScheme } from 'react-native';

import { migrate } from '@/db/repo';
import { dataChanged } from '@/lib/data';
import { onIncomingSms, syncSms } from '@/lib/sms';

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
  const scheme = useColorScheme();
  return (
    <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
      <SQLiteProvider databaseName="smoneys.db" onInit={migrate}>
        <SmsSync />
        <Stack>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="transaction/[id]" options={{ title: 'Transaction', presentation: 'modal' }} />
          <Stack.Screen name="add" options={{ title: 'Add transaction', presentation: 'modal' }} />
        </Stack>
      </SQLiteProvider>
    </ThemeProvider>
  );
}
