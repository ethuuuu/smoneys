import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Label, T, TxRow } from '@/components/ui';
import { dismissRaw, listTransactions, listUnparsed, setStatus } from '@/db/repo';
import { useTheme } from '@/hooks/use-theme';
import { dataChanged, dayLabel, useQuery } from '@/lib/data';

export default function Review() {
  const theme = useTheme();
  const db = useSQLiteContext();
  const data = useQuery(async (d) => ({
    check: await listTransactions(d, { status: 'needs_review' }),
    unread: await listUnparsed(d),
  }));
  const act = (p: Promise<unknown>) => p.then(dataChanged);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top']}>
      <ScrollView contentContainerStyle={styles.page}>
        <T style={styles.h1}>Review</T>
        {data && !data.check.length && !data.unread.length && <T secondary>All caught up. Nothing to check.</T>}

        {!!data?.check.length && (
          <Card style={{ gap: 4 }}>
            <Label>Check these ({data.check.length})</Label>
            <T secondary style={{ fontSize: 14, marginBottom: 4 }}>
              We read these, but some details were missing. Tap one to fix it, or confirm it as is.
            </T>
            {data.check.map((tx) => (
              <View key={tx.id} style={{ gap: 6, paddingBottom: 8 }}>
                <TxRow tx={tx} />
                <Button title="Looks right" kind="secondary" onPress={() => act(setStatus(db, tx.id, 'confirmed'))} />
              </View>
            ))}
          </Card>
        )}

        {!!data?.unread.length && (
          <Card>
            <Label>Couldn&apos;t read ({data.unread.length})</Label>
            <T secondary style={{ fontSize: 14 }}>
              These messages mention money, but we couldn&apos;t tell if it was spent or received.
            </T>
            {data.unread.map((m) => (
              <View key={m.id} style={[styles.msg, { borderColor: theme.backgroundSelected }]}>
                <T secondary style={{ fontSize: 13 }}>
                  {m.sender || 'Pasted'} · {dayLabel(m.received_at)}
                </T>
                <T style={{ fontSize: 15 }}>{m.body}</T>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Button title="Add" onPress={() => router.push({ pathname: '/add', params: { raw: String(m.id) } })} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button title="Not a transaction" kind="secondary" onPress={() => act(dismissRaw(db, m.id))} />
                  </View>
                </View>
              </View>
            ))}
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 16, paddingBottom: 120 },
  h1: { fontSize: 30, fontWeight: '800' },
  msg: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, gap: 8 },
});
