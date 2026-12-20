import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { TransactionForm } from '@/components/transaction-form';
import { Button, Card, Label, T } from '@/components/ui';
import { getTransaction, setStatus, updateTransaction } from '@/db/repo';
import { dataChanged, useQuery } from '@/lib/data';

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
      onSave={async (v) => {
        await updateTransaction(db, tx.id, v, v.remember);
        dataChanged();
        router.back();
      }}>
      <Button
        title="Not a transaction — hide it"
        kind="danger"
        onPress={async () => {
          await setStatus(db, tx.id, 'ignored');
          dataChanged();
          router.back();
        }}
      />
      {tx.body && (
        <Card>
          <Label>Original message{tx.account_name ? ` · ${tx.account_name}` : ''}</Label>
          <T secondary style={{ fontSize: 14 }}>
            {tx.body}
          </T>
        </Card>
      )}
    </TransactionForm>
  );
}
