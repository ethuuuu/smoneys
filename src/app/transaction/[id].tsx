import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { View } from 'react-native';

import { TransactionForm } from '@/components/transaction-form';
import { Button, Quote, T } from '@/components/ui';
import { getTransaction, setStatus, updateTransaction } from '@/db/repo';
import { dataChanged, dayLabel, useQuery } from '@/lib/data';

export default function EditTransaction() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const tx = useQuery((d) => getTransaction(d, Number(id)), [id]);
  if (!tx) return null;

  return (
    <TransactionForm
      key={tx.id}
      canRemember
      initial={{
        direction: tx.direction,
        amountMinor: tx.amount_minor,
        currency: tx.currency,
        categoryId: tx.category_id,
        merchant: tx.merchant,
        note: tx.note,
      }}
      evidence={
        tx.body ? (
          <View style={{ gap: 8 }}>
            <T size={14} weight="medium" tone="muted">
              {[tx.account_name, dayLabel(tx.occurred_at)].filter(Boolean).join(' · ')}
            </T>
            <Quote>{tx.body}</Quote>
          </View>
        ) : undefined
      }
      onSave={async (v) => {
        await updateTransaction(db, tx.id, v, v.remember);
        dataChanged();
        router.back();
      }}>
      <Button
        title="Not a transaction, hide it"
        kind="danger"
        onPress={async () => {
          await setStatus(db, tx.id, 'ignored');
          dataChanged();
          router.back();
        }}
      />
    </TransactionForm>
  );
}
