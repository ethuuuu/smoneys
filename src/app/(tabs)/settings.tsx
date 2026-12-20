import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Button, Field, Screen, Section, T } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { dataChanged, useQuery } from '@/lib/data';
import { hasSmsPermission, importPasted, requestSmsPermission, smsSupported, syncSms } from '@/lib/sms';

export default function Settings() {
  const theme = useTheme();
  const scheme = useColorScheme();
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
      return `Added ${res.added} transactions.`;
    });

  const rescan = () =>
    run(async () => {
      const r = await syncSms(db, { fullRescan: true });
      return r.added ? `Found ${r.added} new transactions.` : 'Up to date. No new transactions.';
    });

  const paste = () =>
    run(async () => {
      const r = await importPasted(db, pasted);
      setPasted('');
      if (!r.found) return 'No amounts found in that text.';
      return `Read ${r.found} messages and added ${r.added} transactions${r.stored < r.found ? ` (${r.found - r.stored} were already saved)` : ''}.`;
    });

  return (
    <Screen title="Settings">
      {!!status && (
        <View style={[styles.status, { backgroundColor: theme.surface }]} accessibilityLiveRegion="polite">
          <T>{status}</T>
        </View>
      )}

      {smsSupported && (
        <Section title="Bank messages">
          <View style={styles.block}>
            <View style={styles.state}>
              <View style={[styles.dot, { backgroundColor: permitted ? theme.income : theme.muted }]} />
              <T weight="semibold">{permitted ? 'Reading new messages' : 'Not reading messages'}</T>
            </View>
            <T tone="muted">
              {permitted
                ? 'New bank and wallet SMS are added as they arrive.'
                : 'Allow SMS access so bank messages are added on their own.'}
            </T>
            {permitted ? (
              <Button title="Look through the last 90 days again" kind="secondary" disabled={busy} onPress={rescan} />
            ) : (
              <Button title="Allow SMS access" disabled={busy} onPress={allow} />
            )}
          </View>
        </Section>
      )}

      <Section title="Paste messages">
        <View style={styles.block}>
          <T tone="muted">Copy bank messages from any app and paste them here. Leave a blank line between messages.</T>
          <Field
            accessibilityLabel="Messages to import"
            multiline
            value={pasted}
            onChangeText={setPasted}
            placeholder="Rs.450.00 debited from A/c XX1234 to SWIGGY…"
            style={{ minHeight: 120, textAlignVertical: 'top', backgroundColor: theme.page }}
          />
          <Button title="Import" disabled={busy || !pasted.trim()} onPress={paste} />
        </View>
      </Section>

      <Section title="Appearance">
        <View style={styles.block}>
          <T>{scheme === 'dark' ? 'Dark' : 'Light'}, following your phone</T>
          <T tone="muted">Change it in your phone’s display settings and smoneys switches with it.</T>
        </View>
      </Section>

      <Section title="Privacy">
        <View style={styles.block}>
          <T tone="muted">
            Everything stays on this phone. smoneys has no account and no server, and keeps only messages that mention an
            amount of money. Personal chats are skipped.
          </T>
        </View>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  status: { borderRadius: 14, padding: 16 },
  block: { gap: 12, paddingVertical: 10 },
  state: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
