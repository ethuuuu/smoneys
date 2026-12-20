import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';

import { Button, Chip, Field, Segmented, T } from '@/components/ui';
import { Font } from '@/constants/theme';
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
  evidence,
  children,
}: {
  initial: Initial;
  canRemember: boolean;
  onSave: (v: FormValues) => Promise<void>;
  /** The message this came from, shown above the form. */
  evidence?: ReactNode;
  /** Extra actions under Save. */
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
    setError('');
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
    <ScrollView style={{ backgroundColor: theme.page }} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {evidence}

      <Segmented
        value={direction}
        onChange={setDirection}
        options={[
          { value: 'debit', label: 'Spent' },
          { value: 'credit', label: 'Received' },
        ]}
      />

      <View style={[styles.amount, { backgroundColor: theme.surface }]}>
        <TextInput
          accessibilityLabel="Currency"
          autoCapitalize="characters"
          maxLength={3}
          value={currency}
          onChangeText={setCurrency}
          selectionColor={theme.ink}
          style={[styles.currency, { color: theme.muted }]}
        />
        <TextInput
          accessibilityLabel="Amount"
          keyboardType="decimal-pad"
          value={amount}
          onChangeText={setAmount}
          placeholder="0"
          placeholderTextColor={theme.muted}
          selectionColor={theme.ink}
          style={[styles.amountInput, { color: direction === 'credit' ? theme.income : theme.ink }]}
        />
      </View>

      <Field label={direction === 'debit' ? 'Paid to' : 'Received from'} value={merchant} onChangeText={setMerchant} placeholder="For example, Swiggy" />

      <View style={{ gap: 10 }}>
        <T size={14} weight="medium" tone="muted">
          Category
        </T>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {shown.map((c) => (
            <Chip key={c.id} label={c.name} color={c.color} selected={c.id === categoryId} onPress={() => setCategoryId(c.id)} />
          ))}
        </View>
      </View>

      {canRemember && !!merchant.trim() && (
        <View style={styles.remember}>
          <T style={{ flex: 1 }}>{`Use this category for ${merchant.trim()} from now on`}</T>
          <Switch
            accessibilityLabel={`Use this category for ${merchant.trim()} from now on`}
            value={remember}
            onValueChange={setRemember}
            trackColor={{ false: theme.line, true: theme.ink }}
            thumbColor={theme.surface}
          />
        </View>
      )}

      <Field label="Note" value={note} onChangeText={setNote} placeholder="Optional" />

      {!!error && (
        <T tone="danger" weight="medium" style={{ paddingHorizontal: 4 }}>
          {error}
        </T>
      )}
      <Button title={saving ? 'Saving…' : 'Save'} disabled={saving} onPress={save} />
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, gap: 20, paddingBottom: 48 },
  amount: { flexDirection: 'row', alignItems: 'baseline', gap: 10, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12 },
  currency: { fontFamily: Font.semibold, fontSize: 18, minWidth: 48, paddingVertical: 4 },
  amountInput: { flex: 1, fontFamily: Font.semibold, fontSize: 40, fontVariant: ['tabular-nums'], paddingVertical: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  remember: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
});
