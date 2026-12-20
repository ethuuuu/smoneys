import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';

import { useTheme } from '@/hooks/use-theme';
import { money } from '@/lib/data';
import type { Transaction } from '@/db/repo';

export const ACCENT = '#208AEF';
export const INCOME = '#2F9E44';
export const DANGER = '#E03131';

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  return <View style={[styles.card, { backgroundColor: t.backgroundElement }, style]}>{children}</View>;
}

export function Label({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <Text style={[styles.label, { color: t.textSecondary }]}>{children}</Text>;
}

export function T({ children, style, secondary, numberOfLines }: { children: ReactNode; style?: object; secondary?: boolean; numberOfLines?: number }) {
  const t = useTheme();
  return (
    <Text numberOfLines={numberOfLines} style={[{ color: secondary ? t.textSecondary : t.text, fontSize: 16 }, style]}>
      {children}
    </Text>
  );
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
}) {
  const t = useTheme();
  const bg = kind === 'primary' ? ACCENT : t.backgroundSelected;
  const fg = kind === 'primary' ? '#fff' : kind === 'danger' ? DANGER : t.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}>
      <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function Chip({ label, selected, color, onPress }: { label: string; selected: boolean; color?: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, { borderColor: selected ? color ?? ACCENT : t.backgroundSelected, backgroundColor: selected ? (color ?? ACCENT) + '22' : 'transparent' }]}>
      {color && <View style={[styles.dot, { backgroundColor: color }]} />}
      <Text style={{ color: t.text, fontSize: 14, fontWeight: selected ? '700' : '500' }}>{label}</Text>
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Label>{props.label}</Label>
      <TextInput
        placeholderTextColor={t.textSecondary}
        accessibilityLabel={props.label}
        {...props}
        style={[styles.input, { color: t.text, backgroundColor: t.backgroundElement }, props.style]}
      />
    </View>
  );
}

export function TxRow({ tx }: { tx: Transaction }) {
  const t = useTheme();
  const credit = tx.direction === 'credit';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: String(tx.id) } })}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: t.backgroundSelected }]}>
      <View style={[styles.avatar, { backgroundColor: tx.color + '33' }]}>
        <Text style={{ color: tx.color, fontWeight: '700' }}>{(tx.merchant ?? tx.category).slice(0, 1).toUpperCase()}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <T numberOfLines={1} style={{ fontWeight: '600' }}>
          {tx.merchant ?? (credit ? 'Money received' : 'Payment')}
        </T>
        <T secondary numberOfLines={1} style={{ fontSize: 13 }}>
          {tx.category}
          {tx.account_name ? ` · ${tx.account_name}` : ''}
          {tx.status === 'needs_review' ? ' · needs review' : ''}
        </T>
      </View>
      <T style={{ fontWeight: '700', color: credit ? INCOME : t.text }}>
        {money(credit ? tx.amount_minor : -tx.amount_minor, tx.currency, { sign: true })}
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, padding: 16, gap: 12 },
  label: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  button: { borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, alignItems: 'center', minHeight: 48 },
  buttonText: { fontSize: 16, fontWeight: '700' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1.5, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 12, minHeight: 40 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  input: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, minHeight: 48 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 4, borderRadius: 12 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
