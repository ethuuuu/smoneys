import { useMemo, useState } from 'react';
import { SectionList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Empty, Field, PageTitle, T, TxRow } from '@/components/ui';
import { listTransactions, type Transaction } from '@/db/repo';
import { useTheme } from '@/hooks/use-theme';
import { dayLabel, money, useQuery } from '@/lib/data';

// The day's spending, only when every row in it is the same currency.
function daySpent(rows: Transaction[]) {
  const debits = rows.filter((t) => t.direction === 'debit');
  if (!debits.length || new Set(debits.map((t) => t.currency)).size > 1) return null;
  return money(
    debits.reduce((a, t) => a + t.amount_minor, 0),
    debits[0].currency,
  );
}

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
    return [...byDay].map(([title, data]) => ({ title, data, spent: daySpent(data) }));
  }, [all, q]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.page }} edges={['top']}>
      <SectionList
        contentContainerStyle={styles.page}
        sections={sections}
        keyExtractor={(t) => String(t.id)}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            <PageTitle title="Activity" />
            <Field placeholder="Search merchant, category or account" value={q} onChangeText={setQ} returnKeyType="search" />
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.dayHead}>
            <T size={15} weight="semibold" tone="muted" style={{ flex: 1 }}>
              {section.title}
            </T>
            {section.spent && (
              <T num size={14} tone="muted">
                {`Spent ${section.spent}`}
              </T>
            )}
          </View>
        )}
        renderItem={({ item, index, section }) => (
          <View
            style={[
              styles.item,
              { backgroundColor: theme.surface },
              index === 0 && styles.top,
              index === section.data.length - 1 && styles.bottom,
            ]}>
            <TxRow tx={item} first={index === 0} />
          </View>
        )}
        ListEmptyComponent={
          all ? (
            q ? (
              <Empty title="No matches" body={`Nothing matches "${q.trim()}". Try a merchant or a category name.`} />
            ) : (
              <Empty title="No transactions yet" body="Bank messages and transactions you add show up here, newest first." />
            )
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 120 },
  dayHead: { flexDirection: 'row', alignItems: 'baseline', paddingTop: 24, paddingBottom: 8, paddingHorizontal: 4 },
  item: { paddingHorizontal: 16 },
  top: { borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 4 },
  bottom: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16, paddingBottom: 4 },
});
