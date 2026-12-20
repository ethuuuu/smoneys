import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';

import { Button, Chip, DANGER, Field, Label, T } from '@/components/ui';
import { listCategories } from '@/db/repo';
import { useTheme } from '@/hooks/use-theme';
import { useQuery } from '@/lib/data';
import { exponentOf, toMinor, type Direction } from '@/parser/parse';

export type FormValues = {
  direction: Direction;
  amountMinor: number;
  currency: string;
  categoryId: number;
  merchant: string | null;
  note: string | null;
  remember: boolean;
};

type Initial = { direction: Direction; amountMinor?: number; currency: string; categoryId?: number; merchant?: string | null; note?: string | null };

export function TransactionForm({
  initial,
  canRemember,
  onSave,
  children,
}: {
  initial: Initial;
  canRemember: boolean;
  onSave: (v: FormValues) => Promise<void>;
  children?: ReactNode;
}) {
  const theme = useTheme();
  const categories = useQuery((db) => listCategories(db));
  const exp = exponentOf(initial.currency);
  const [direction, setDirection] = useState(initial.direction);
  const [amount, setAmount] = useState(initial.amountMinor !== undefined ? (initial.amountMinor / 10 ** exp).toFixed(exp) : '');
  const [currency, setCurrency] = useState(initial.currency);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [merchant, setMerchant] = useState(initial.merchant ?? '');
  const [note, setNote] = useState(initial.note ?? '');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const kind = direction === 'debit' ? 'expense' : 'income';
  const shown = categories?.filter((c) => c.kind === kind) ?? [];

  const save = async () => {
    const cleanAmount = amount.replace(/,/g, '').trim();
    const cur = currency.trim().toUpperCase();
    if (!/^\d+(\.\d+)?$/.test(cleanAmount) || toMinor(cleanAmount, cur) <= 0) return setError('Enter an amount above zero, like 450 or 450.50.');
    if (!/^[A-Z]{3}$/.test(cur)) return setError('Currency is a 3-letter code, like INR, KES or USD.');
    // Default: the last category of the kind ("Uncategorized" / "Other Income").
    const cat = shown.find((c) => c.id === categoryId) ?? shown[shown.length - 1];
    if (!cat) return setError('Pick a category.');
    setSaving(true);
    try {
      await onSave({
        direction,
        amountMinor: toMinor(cleanAmount, cur),
        currency: cur,
        categoryId: cat.id,
        merchant: merchant.trim() || null,
        note: note.trim() || null,
        remember,
      });
    } catch (e) {
      setError(`Could not save: ${String(e)}`);
      setSaving(false);
    }
  };

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <View style={styles.row} accessibilityRole="radiogroup">
        <Chip label="Expense" selected={direction === 'debit'} onPress={() => setDirection('debit')} />
        <Chip label="Income" selected={direction === 'credit'} onPress={() => setDirection('credit')} />
      </View>
      <View style={styles.row}>
        <View style={{ flex: 3 }}>
          <Field label="Amount" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} placeholder="0.00" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Currency" autoCapitalize="characters" maxLength={3} value={currency} onChangeText={setCurrency} />
        </View>
      </View>
      <Field label={direction === 'debit' ? 'Paid to' : 'Received from'} value={merchant} onChangeText={setMerchant} placeholder="e.g. Swiggy" />
      <View style={{ gap: 8 }}>
        <Label>Category</Label>
        <View style={[styles.row, { flexWrap: 'wrap' }]} accessibilityRole="radiogroup">
          {shown.map((c) => (
            <Chip key={c.id} label={c.name} color={c.color} selected={c.id === categoryId} onPress={() => setCategoryId(c.id)} />
          ))}
        </View>
      </View>
      {canRemember && !!merchant.trim() && (
        <View style={[styles.row, { justifyContent: 'space-between', alignItems: 'center' }]}>
          <T style={{ flex: 1 }}>Always use this category for {merchant.trim()}</T>
          <Switch accessibilityLabel={`Always use this category for ${merchant.trim()}`} value={remember} onValueChange={setRemember} />
        </View>
      )}
      <Field label="Note" value={note} onChangeText={setNote} placeholder="Optional" />
      {!!error && <T style={{ color: DANGER }}>{error}</T>}
      <Button title={saving ? 'Saving…' : 'Save'} disabled={saving} onPress={save} />
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 16, paddingBottom: 48 },
  row: { flexDirection: 'row', gap: 8 },
});
