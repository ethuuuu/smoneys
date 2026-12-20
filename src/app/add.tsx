import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { TransactionForm } from '@/components/transaction-form';
import { Card, Label, T } from '@/components/ui';
import { addManual, getRaw, primaryCurrency } from '@/db/repo';
import { dataChanged, useQuery } from '@/lib/data';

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
      onSave={async (v) => {
        await addManual(db, {
          ...v,
          occurredAt: ctx.message?.received_at ?? Date.now(),
          rawMessageId: ctx.message?.id,
        });
        dataChanged();
        router.back();
      }}>
      {ctx.message && (
        <Card>
          <Label>Message</Label>
          <T secondary style={{ fontSize: 14 }}>
            {ctx.message.body}
          </T>
        </Card>
      )}
    </TransactionForm>
  );
}
