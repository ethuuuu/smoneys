import { useMemo, useState } from 'react';
import { SectionList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Field, Label, T, TxRow } from '@/components/ui';
import { listTransactions, type Transaction } from '@/db/repo';
import { useTheme } from '@/hooks/use-theme';
import { dayLabel, useQuery } from '@/lib/data';

export default function Activity() {
  const theme = useTheme();
  const [q, setQ] = useState('');
  const all = useQuery((db) => listTransactions(db));

  const sections = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const rows = (all ?? []).filter(
      (t) => !needle || [t.merchant, t.category, t.account_name, t.note].some((v) => v?.toLowerCase().includes(needle)),
    );
    const byDay = new Map<string, Transaction[]>();
    for (const t of rows) {
      const k = dayLabel(t.occurred_at);
      byDay.set(k, [...(byDay.get(k) ?? []), t]);
    }
    return [...byDay].map(([title, data]) => ({ title, data }));
  }, [all, q]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top']}>
      <SectionList
        contentContainerStyle={styles.page}
        sections={sections}
        keyExtractor={(t) => String(t.id)}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 8 }}>
            <T style={styles.h1}>Activity</T>
            <Field label="Search" placeholder="Merchant, category, account…" value={q} onChangeText={setQ} />
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={{ paddingTop: 16, paddingBottom: 4 }}>
            <Label>{section.title}</Label>
          </View>
        )}
        renderItem={({ item }) => <TxRow tx={item} />}
        ListEmptyComponent={all ? <T secondary>{q ? "Nothing matches." : "No transactions yet."}</T> : undefined}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, paddingBottom: 120 },
  h1: { fontSize: 30, fontWeight: '800' },
});
