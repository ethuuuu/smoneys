import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ACCENT, Button, Card, INCOME, Label, T, TxRow } from '@/components/ui';
import { listTransactions, monthSummary, primaryCurrency, reviewCount } from '@/db/repo';
import { useTheme } from '@/hooks/use-theme';
import { dataChanged, money, monthRange, useQuery } from '@/lib/data';
import { hasSmsPermission, requestSmsPermission, smsSupported, syncSms } from '@/lib/sms';

export default function Home() {
  const theme = useTheme();
  const db = useSQLiteContext();
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const permitted = useQuery(() => hasSmsPermission());

  const data = useQuery(
    async (d) => {
      const { from, to } = monthRange(ym.y, ym.m);
      const currency = await primaryCurrency(d);
      const [summary, recent, review] = await Promise.all([
        currency ? monthSummary(d, from, to, currency) : null,
        listTransactions(d, { from, to, limit: 5 }),
        reviewCount(d),
      ]);
      return { currency, summary, recent, review };
    },
    [ym.y, ym.m],
  );

  const allow = async () => {
    const r = await requestSmsPermission();
    if (r === 'blocked') return setBlocked(true);
    if (r === 'granted') {
      setBusy(true);
      await syncSms(db).finally(() => setBusy(false));
    }
    dataChanged();
  };

  const shift = (n: number) => setYm(({ y, m }) => ({ y: m + n < 0 ? y - 1 : m + n > 11 ? y + 1 : y, m: (m + n + 12) % 12 }));
  const isCurrent = ym.y === now.getFullYear() && ym.m === now.getMonth();
  const title = new Date(ym.y, ym.m).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const s = data?.summary;
  const maxCat = Math.max(1, ...(s?.byCategory.map((c) => c.total) ?? [1]));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top']}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.header}>
          <T style={styles.h1}>smoneys</T>
          <Pressable accessibilityRole="button" accessibilityLabel="Add transaction" onPress={() => router.push('/add')} style={styles.add}>
            <T style={{ color: '#fff', fontSize: 26, lineHeight: 28 }}>+</T>
          </Pressable>
        </View>

        {smsSupported && permitted === false && (
          <Card>
            <T style={{ fontSize: 18, fontWeight: '700' }}>Track spending automatically</T>
            <T secondary>
              smoneys reads bank and wallet SMS on this phone and turns them into transactions. Messages never leave your
              device.
            </T>
            {blocked ? (
              <>
                <T secondary>SMS access was turned off. Open settings → Permissions → SMS → Allow.</T>
                <Button title="Open settings" onPress={() => Linking.openSettings()} />
              </>
            ) : (
              <Button title="Allow SMS access" onPress={allow} />
            )}
          </Card>
        )}
        {busy && (
          <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
            <ActivityIndicator color={ACCENT} />
            <T>Reading the last 90 days of messages…</T>
          </Card>
        )}

        <View style={styles.month}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => shift(-1)} hitSlop={12}>
            <T style={styles.arrow}>‹</T>
          </Pressable>
          <T style={{ fontSize: 18, fontWeight: '600' }}>{title}</T>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next month"
            disabled={isCurrent}
            onPress={() => shift(1)}
            hitSlop={12}>
            <T style={[styles.arrow, isCurrent && { opacity: 0.25 }]}>›</T>
          </Pressable>
        </View>

        {data?.currency && s ? (
          <Card>
            <Label>Spent</Label>
            <T style={styles.big}>{money(s.expense, data.currency)}</T>
            <View style={styles.split}>
              <View style={{ flex: 1 }}>
                <Label>Received</Label>
                <T style={[styles.mid, { color: INCOME }]}>{money(s.income, data.currency)}</T>
              </View>
              <View style={{ flex: 1 }}>
                <Label>Net</Label>
                <T style={styles.mid}>{money(s.income - s.expense, data.currency, { sign: true })}</T>
              </View>
            </View>
          </Card>
        ) : (
          data && (
            <Card>
              <T secondary>
                No transactions yet. {smsSupported ? 'Allow SMS access above, or tap + to add one.' : 'Tap + to add one, or paste bank messages in Settings.'}
              </T>
            </Card>
          )
        )}

        {!!data?.review && (
          <Pressable accessibilityRole="button" onPress={() => router.push('/review')}>
            <Card style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: ACCENT + '1A' }}>
              <T style={{ fontWeight: '600' }}>
                {data.review} {data.review === 1 ? 'item needs' : 'items need'} a quick check
              </T>
              <T style={{ color: ACCENT, fontWeight: '700' }}>Review ›</T>
            </Card>
          </Pressable>
        )}

        {!!s?.byCategory.length && data?.currency && (
          <Card>
            <Label>Where it went</Label>
            {s.byCategory.map((c) => (
              <View key={c.name} style={{ gap: 4 }} accessible accessibilityLabel={`${c.name}: ${money(c.total, data.currency!)}`}>
                <View style={styles.split}>
                  <T style={{ flex: 1 }}>{c.name}</T>
                  <T style={{ fontWeight: '600' }}>{money(c.total, data.currency!)}</T>
                </View>
                <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
                  <View style={[styles.bar, { width: `${(c.total / maxCat) * 100}%`, backgroundColor: c.color }]} />
                </View>
              </View>
            ))}
          </Card>
        )}

        {!!data?.recent.length && (
          <Card style={{ gap: 4 }}>
            <View style={styles.split}>
              <Label>Recent</Label>
              <Pressable accessibilityRole="button" onPress={() => router.push('/activity')} hitSlop={8}>
                <T style={{ color: ACCENT, fontWeight: '600', fontSize: 14 }}>See all</T>
              </Pressable>
            </View>
            {data.recent.map((tx) => (
              <TxRow key={tx.id} tx={tx} />
            ))}
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 16, paddingBottom: 120 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  h1: { fontSize: 30, fontWeight: '800' },
  add: { width: 44, height: 44, borderRadius: 22, backgroundColor: ACCENT, alignItems: 'center', justifyContent: 'center' },
  month: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 8 },
  arrow: { fontSize: 30, paddingHorizontal: 8 },
  big: { fontSize: 36, fontWeight: '800' },
  mid: { fontSize: 20, fontWeight: '700' },
  split: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  bar: { height: 8, borderRadius: 4 },
});
