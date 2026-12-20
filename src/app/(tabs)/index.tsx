import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';

import { Button, Empty, Fact, Notice, Screen, Section, T, TxRow } from '@/components/ui';
import { listTransactions, monthSummary, primaryCurrency, reviewCount } from '@/db/repo';
import { useTheme } from '@/hooks/use-theme';
import { dataChanged, money, monthRange, useQuery } from '@/lib/data';
import { hasSmsPermission, requestSmsPermission, smsSupported, syncSms } from '@/lib/sms';

export default function Month() {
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
  const cur = data?.currency;
  const spent = s?.expense ?? 0;

  const arrow = (label: string, glyph: string, n: number, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => shift(n)}
      style={({ pressed }) => [styles.arrow, { backgroundColor: theme.surface, opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }]}>
      <T size={30} weight="regular" style={{ lineHeight: 32, marginTop: -3 }}>
        {glyph}
      </T>
    </Pressable>
  );

  return (
    <Screen
      title={title}
      action={
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {arrow('Previous month', '‹', -1)}
          {arrow('Next month', '›', 1, isCurrent)}
        </View>
      }>
      {smsSupported && permitted === false && (
        <Section>
          <View style={styles.pad}>
            <T size={18} weight="semibold">
              Read bank messages automatically
            </T>
            <T tone="muted">
              smoneys turns bank and wallet SMS on this phone into transactions. Messages never leave your phone.
            </T>
            {blocked ? (
              <>
                <T tone="muted">SMS access is turned off. In settings, open Permissions, then SMS, then Allow.</T>
                <Button title="Open settings" onPress={() => Linking.openSettings()} />
              </>
            ) : (
              <Button title="Allow SMS access" onPress={allow} />
            )}
          </View>
        </Section>
      )}

      {busy && (
        <View style={styles.busy}>
          <ActivityIndicator color={theme.ink} />
          <T tone="muted">Reading the last 90 days of messages…</T>
        </View>
      )}

      {!!data?.review && (
        <Notice
          text={`${data.review} ${data.review === 1 ? 'transaction needs' : 'transactions need'} a check`}
          action="Check"
          onPress={() => router.push('/review')}
        />
      )}

      {cur && s && (s.expense > 0 || s.income > 0) ? (
        <>
          <Section>
            <View style={styles.pad}>
              <View style={{ gap: 2 }} accessible accessibilityLabel={`Spent ${money(spent, cur)}`}>
                <T tone="muted">Spent</T>
                <T num size={40} weight="semibold" style={{ letterSpacing: -0.8 }}>
                  {money(spent, cur)}
                </T>
              </View>
              {spent > 0 && (
                <View style={styles.stack} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  {s.byCategory.map((c) => (
                    <View key={c.name} style={{ flex: c.total, backgroundColor: c.color }} />
                  ))}
                </View>
              )}
            </View>
            <Fact label="Received" value={money(s.income, cur)} tone="income" />
            <Fact label="Left over" value={money(s.income - s.expense, cur, { sign: true })} />
          </Section>

          {!!s.byCategory.length && (
            <Section title="Where it went">
              {s.byCategory.map((c) => (
                <View
                  key={c.name}
                  style={styles.cat}
                  accessible
                  accessibilityLabel={`${c.name}: ${money(c.total, cur)}, ${Math.round((c.total / spent) * 100)} percent`}>
                  <View style={[styles.dot, { backgroundColor: c.color }]} />
                  <T style={{ flex: 1 }} numberOfLines={1}>
                    {c.name}
                  </T>
                  <T num tone="muted" size={14}>
                    {Math.round((c.total / spent) * 100)}%
                  </T>
                  <T num weight="medium" style={styles.catAmount}>
                    {money(c.total, cur)}
                  </T>
                </View>
              ))}
            </Section>
          )}
        </>
      ) : (
        data && (
          <Empty
            title={isCurrent ? 'Nothing this month yet' : 'Nothing this month'}
            body={
              smsSupported
                ? 'New bank messages show up here on their own. You can also add a transaction by hand.'
                : 'Add a transaction by hand, or paste bank messages in Settings.'
            }
          />
        )
      )}

      {!!data?.recent.length && (
        <Section title="Latest" action={{ label: 'See all', onPress: () => router.push('/activity') }}>
          {data.recent.map((tx, i) => (
            <TxRow key={tx.id} tx={tx} first={i === 0} />
          ))}
        </Section>
      )}

      <Button title="Add transaction" kind="secondary" onPress={() => router.push('/add')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { gap: 12, paddingVertical: 10 },
  arrow: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  busy: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4 },
  stack: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2 },
  cat: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  catAmount: { minWidth: 96, textAlign: 'right' },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
