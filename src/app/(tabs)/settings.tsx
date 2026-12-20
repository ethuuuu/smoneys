import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Linking, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Field, INCOME, Label, T } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { dataChanged, useQuery } from '@/lib/data';
import { hasSmsPermission, importPasted, requestSmsPermission, smsSupported, syncSms } from '@/lib/sms';

export default function Settings() {
  const theme = useTheme();
  const db = useSQLiteContext();
  const permitted = useQuery(() => hasSmsPermission());
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [pasted, setPasted] = useState('');

  const run = async (job: () => Promise<string>) => {
    setBusy(true);
    try {
      setStatus(await job());
    } catch (e) {
      setStatus(`Something went wrong: ${String(e)}`);
    } finally {
      setBusy(false);
      dataChanged();
    }
  };

  const allow = () =>
    run(async () => {
      const r = await requestSmsPermission();
      if (r === 'blocked') {
        Linking.openSettings();
        return 'Turn on SMS in Permissions, then come back.';
      }
      if (r === 'denied') return 'SMS access not given.';
      const res = await syncSms(db);
      return `Imported ${res.added} transactions.`;
    });

  const rescan = () =>
    run(async () => {
      const r = await syncSms(db, { fullRescan: true });
      return r.added ? `Found ${r.added} new transactions.` : 'Up to date. No new transactions found.';
    });

  const paste = () =>
    run(async () => {
      const r = await importPasted(db, pasted);
      setPasted('');
      if (!r.found) return 'No amounts found in that text.';
      return `Read ${r.found} messages, added ${r.added} transactions${r.stored < r.found ? ` (${r.found - r.stored} already saved)` : ''}.`;
    });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top']}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <T style={styles.h1}>Settings</T>
        {!!status && (
          <Card>
            <T>{status}</T>
          </Card>
        )}

        {smsSupported && (
          <Card>
            <Label>SMS access</Label>
            {permitted ? (
              <>
                <T style={{ color: INCOME, fontWeight: '600' }}>On. New bank messages are added automatically.</T>
                <Button title="Rescan last 90 days" kind="secondary" disabled={busy} onPress={rescan} />
              </>
            ) : (
              <>
                <T secondary>Off. Allow it so bank messages are added automatically.</T>
                <Button title="Allow SMS access" disabled={busy} onPress={allow} />
              </>
            )}
          </Card>
        )}

        <Card>
          <Label>Paste messages</Label>
          <T secondary style={{ fontSize: 14 }}>
            Copy bank messages from any app and paste them here. Separate messages with a blank line.
          </T>
          <Field
            label="Messages"
            multiline
            value={pasted}
            onChangeText={setPasted}
            placeholder="Rs.450.00 debited from A/c XX1234 to SWIGGY…"
            style={{ minHeight: 120, textAlignVertical: 'top' }}
          />
          <Button title="Import" disabled={busy || !pasted.trim()} onPress={paste} />
        </Card>

        <Card>
          <Label>Privacy</Label>
          <T secondary style={{ fontSize: 14 }}>
            Everything stays on this phone. smoneys has no account and no server, and only keeps messages that mention an
            amount of money. Personal chats are skipped.
          </T>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 16, paddingBottom: 120 },
  h1: { fontSize: 30, fontWeight: '800' },
});
