import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Font, type Palette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { money } from '@/lib/data';
import type { Transaction } from '@/db/repo';

type Tone = 'ink' | 'muted' | 'income' | 'danger' | 'attention' | 'onPrimary';

export function T({
  children,
  size = 16,
  weight = 'regular',
  tone = 'ink',
  num,
  style,
  numberOfLines,
}: {
  children: ReactNode;
  size?: number;
  weight?: keyof typeof Font;
  tone?: Tone;
  /** Tabular figures, so amounts line up. */
  num?: boolean;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const t = useTheme();
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[
        { color: t[tone], fontFamily: Font[weight], fontSize: size, lineHeight: Math.round(size * 1.35) },
        num && styles.num,
        style,
      ]}>
      {children}
    </Text>
  );
}

/** A tab screen: page background, title row, scrolling content. */
export function Screen({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  const t = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.page }} edges={['top']}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <PageTitle title={title} action={action} />
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function PageTitle({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View style={styles.titleRow}>
      <T size={28} weight="semibold" style={{ flex: 1, letterSpacing: -0.4 }} numberOfLines={1}>
        {title}
      </T>
      {action}
    </View>
  );
}

/** A block of the document: a short heading with an optional local action, then a surface. */
export function Section({
  title,
  action,
  children,
  bare,
  style,
}: {
  title?: string;
  action?: { label: string; onPress: () => void };
  children: ReactNode;
  /** Skip the surface, for content that brings its own. */
  bare?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: 8 }}>
      {(title || action) && (
        <View style={styles.sectionHead}>
          {title && (
            <T size={15} weight="semibold" tone="muted" style={{ flex: 1 }}>
              {title}
            </T>
          )}
          {action && (
            <Pressable accessibilityRole="button" onPress={action.onPress} hitSlop={12}>
              <T size={15} weight="semibold">
                {action.label}
              </T>
            </Pressable>
          )}
        </View>
      )}
      {bare ? children : <View style={[styles.surface, { backgroundColor: t.surface }, style]}>{children}</View>}
    </View>
  );
}

/** One aligned fact: label on the left, value on the right. */
export function Fact({ label, value, tone = 'ink', strong }: { label: string; value: string; tone?: Tone; strong?: boolean }) {
  return (
    <View style={styles.fact} accessible accessibilityLabel={`${label}: ${value}`}>
      <T tone="muted" style={{ flex: 1 }}>
        {label}
      </T>
      <T num weight={strong ? 'semibold' : 'medium'} tone={tone} size={strong ? 17 : 16}>
        {value}
      </T>
    </View>
  );
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  compact,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  compact?: boolean;
}) {
  const t = useTheme();
  const bg = kind === 'primary' ? t.primary : t.sunken;
  const fg: Tone = kind === 'primary' ? 'onPrimary' : kind === 'danger' ? 'danger' : 'ink';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compact,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 },
      ]}>
      <T weight="semibold" tone={fg} size={compact ? 15 : 16}>
        {title}
      </T>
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
      style={[styles.chip, { backgroundColor: selected ? t.primary : t.sunken }]}>
      {color && <View style={[styles.dot, { backgroundColor: color }]} />}
      <T size={14} weight="medium" tone={selected ? 'onPrimary' : 'ink'}>
        {label}
      </T>
    </Pressable>
  );
}

/** Two-way switch, e.g. Expense / Income. */
export function Segmented<V extends string>({ value, options, onChange }: { value: V; options: { value: V; label: string }[]; onChange: (v: V) => void }) {
  const t = useTheme();
  return (
    <View style={[styles.segmented, { backgroundColor: t.sunken }]} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, on && { backgroundColor: t.surface }]}>
            <T weight={on ? 'semibold' : 'medium'} tone={on ? 'ink' : 'muted'}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Field({ label, style, ...props }: TextInputProps & { label?: string }) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label && (
        <T size={14} weight="medium" tone="muted">
          {label}
        </T>
      )}
      <TextInput
        placeholderTextColor={t.muted}
        selectionColor={t.ink}
        cursorColor={t.ink}
        accessibilityLabel={label ?? props.placeholder}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        style={[styles.input, { color: t.ink, backgroundColor: t.surface, borderColor: focused ? t.ink : t.line }, style]}
      />
    </View>
  );
}

/** Amber line for things that need the user. */
export function Notice({ text, action, onPress }: { text: string; action: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${text}. ${action}`}
      onPress={onPress}
      style={({ pressed }) => [styles.notice, { backgroundColor: t.attentionBg, opacity: pressed ? 0.8 : 1 }]}>
      <T tone="attention" weight="medium" style={{ flex: 1 }}>
        {text}
      </T>
      <T tone="attention" weight="semibold">
        {action}
      </T>
    </Pressable>
  );
}

export function Empty({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <T size={18} weight="semibold">
        {title}
      </T>
      <T tone="muted">{body}</T>
      {children}
    </View>
  );
}

/** Message text quoted as evidence. */
export function Quote({ children }: { children: string }) {
  const t = useTheme();
  return (
    <View style={[styles.quote, { backgroundColor: t.sunken }]}>
      <T size={14} tone="muted" style={{ lineHeight: 21 }}>
        {children}
      </T>
    </View>
  );
}

export function txTitle(tx: Transaction) {
  return tx.merchant ?? (tx.direction === 'credit' ? 'Money received' : 'Payment');
}

export function TxRow({ tx, first }: { tx: Transaction; first?: boolean }) {
  const t = useTheme();
  const credit = tx.direction === 'credit';
  const amount = money(credit ? tx.amount_minor : -tx.amount_minor, tx.currency, { sign: true });
  const meta = [tx.category, tx.account_name, tx.status === 'needs_review' ? 'Check' : null].filter(Boolean).join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${txTitle(tx)}, ${amount}, ${meta}`}
      onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: String(tx.id) } })}
      style={({ pressed }) => [styles.row, !first && { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }, pressed && { opacity: 0.6 }]}>
      <View style={[styles.avatar, { backgroundColor: tx.color + '26' }]}>
        <View style={[styles.avatarDot, { backgroundColor: tx.color }]} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T weight="medium" numberOfLines={1}>
          {txTitle(tx)}
        </T>
        <T size={13} tone="muted" numberOfLines={1}>
          {meta}
        </T>
      </View>
      <T num weight="semibold" tone={credit ? 'income' : 'ink'}>
        {amount}
      </T>
    </Pressable>
  );
}

export function navTheme(t: Palette, dark: boolean) {
  return {
    dark,
    colors: { primary: t.ink, background: t.page, card: t.page, text: t.ink, border: t.line, notification: t.danger },
    fonts: {
      regular: { fontFamily: Font.regular, fontWeight: '400' as const },
      medium: { fontFamily: Font.medium, fontWeight: '500' as const },
      bold: { fontFamily: Font.semibold, fontWeight: '600' as const },
      heavy: { fontFamily: Font.bold, fontWeight: '700' as const },
    },
  };
}

const styles = StyleSheet.create({
  num: { fontVariant: ['tabular-nums'] },
  page: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 120, gap: 28 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
  surface: { borderRadius: 16, paddingHorizontal: 16, paddingVertical: 8 },
  fact: { flexDirection: 'row', alignItems: 'baseline', gap: 12, paddingVertical: 10 },
  button: { borderRadius: 12, paddingVertical: 13, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  compact: { minHeight: 40, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 999, paddingVertical: 9, paddingHorizontal: 14, minHeight: 40 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  segmented: { flexDirection: 'row', borderRadius: 12, padding: 4 },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 40, borderRadius: 9 },
  input: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, fontFamily: Font.regular, minHeight: 48 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, minHeight: 52 },
  empty: { gap: 8, paddingVertical: 16 },
  quote: { borderRadius: 12, padding: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 64 },
  avatar: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  avatarDot: { width: 10, height: 10, borderRadius: 5 },
});
