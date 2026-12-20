import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { View } from 'react-native';

import { TransactionForm } from '@/components/transaction-form';
import { Quote, T } from '@/components/ui';
import { addManual, getRaw, primaryCurrency } from '@/db/repo';
import { dataChanged, dayLabel, useQuery } from '@/lib/data';

// Manual entry; with ?raw=<id> it turns an unreadable SMS into a transaction.
export default function AddTransaction() {
  const { raw } = useLocalSearchParams<{ raw?: string }>();
  const db = useSQLiteContext();
  const ctx = useQuery(
    async (d) => ({ currency: (await primaryCurrency(d)) ?? 'INR', message: raw ? await getRaw(d, Number(raw)) : null }),
    [raw],
  );
  if (!ctx) return null;

  return (
    <TransactionForm
      canRemember={false}
      initial={{ direction: 'debit', currency: ctx.currency }}
      evidence={
        ctx.message ? (
          <View style={{ gap: 8 }}>
            <T size={14} weight="medium" tone="muted">
              {`${ctx.message.sender || 'Pasted'} · ${dayLabel(ctx.message.received_at)}`}
            </T>
            <Quote>{ctx.message.body}</Quote>
          </View>
        ) : undefined
      }
      onSave={async (v) => {
        await addManual(db, {
          ...v,
          occurredAt: ctx.message?.received_at ?? Date.now(),
          rawMessageId: ctx.message?.id,
        });
        dataChanged();
        router.back();
      }}
    />
  );
}
