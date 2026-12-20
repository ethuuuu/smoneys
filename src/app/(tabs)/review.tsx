import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, View } from 'react-native';

import { Button, Empty, Quote, Screen, Section, T, TxRow } from '@/components/ui';
import { dismissRaw, listTransactions, listUnparsed, setStatus } from '@/db/repo';
import { dataChanged, dayLabel, useQuery } from '@/lib/data';

export default function Review() {
  const db = useSQLiteContext();
  const data = useQuery(async (d) => ({
    check: await listTransactions(d, { status: 'needs_review' }),
    unread: await listUnparsed(d),
  }));
  const act = (p: Promise<unknown>) => p.then(dataChanged);

  return (
    <Screen title="Check">
      {data && !data.check.length && !data.unread.length && (
        <Empty title="All checked" body="When a bank message is unclear, it waits here until you confirm or fix it." />
      )}

      {!!data?.check.length && (
        <View style={{ gap: 8 }}>
          <View style={styles.intro}>
            <T size={18} weight="semibold">{`Confirm ${data.check.length} ${data.check.length === 1 ? 'transaction' : 'transactions'}`}</T>
            <T tone="muted">Some details were missing. Tap one to fix it, or confirm it as it is.</T>
          </View>
          {data.check.map((tx) => (
            <Section key={tx.id}>
              <TxRow tx={tx} first />
              <View style={styles.actions}>
                <Button title="Looks right" kind="secondary" compact onPress={() => act(setStatus(db, tx.id, 'confirmed'))} />
              </View>
            </Section>
          ))}
        </View>
      )}

      {!!data?.unread.length && (
        <View style={{ gap: 8 }}>
          <View style={styles.intro}>
            <T size={18} weight="semibold">{`${data.unread.length} ${data.unread.length === 1 ? 'message' : 'messages'} we could not read`}</T>
            <T tone="muted">These mention money, but not whether it was spent or received.</T>
          </View>
          {data.unread.map((m) => (
            <Section key={m.id}>
              <View style={styles.msg}>
                <T size={14} weight="medium" tone="muted">
                  {`${m.sender || 'Pasted'} · ${dayLabel(m.received_at)}`}
                </T>
                <Quote>{m.body}</Quote>
                <View style={styles.pair}>
                  <View style={{ flex: 1 }}>
                    <Button title="Add it" compact onPress={() => router.push({ pathname: '/add', params: { raw: String(m.id) } })} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button title="Not money" kind="secondary" compact onPress={() => act(dismissRaw(db, m.id))} />
                  </View>
                </View>
              </View>
            </Section>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { gap: 4, paddingHorizontal: 4, paddingBottom: 4 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', paddingBottom: 8 },
  msg: { gap: 10, paddingVertical: 8 },
  pair: { flexDirection: 'row', gap: 8 },
});
