import { useFocusEffect } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useState, useSyncExternalStore } from 'react';

import { exponentOf } from '@/parser/parse';

// One counter for "the data changed": screens re-query when it moves.
let version = 0;
const listeners = new Set<() => void>();
export function dataChanged() {
  version++;
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Runs `load` on focus and whenever data changes. */
export function useQuery<T>(load: (db: SQLiteDatabase) => Promise<T>, deps: unknown[] = []): T | undefined {
  const db = useSQLiteContext();
  const v = useSyncExternalStore(subscribe, () => version);
  const [value, setValue] = useState<T>();
  const key = JSON.stringify(deps); // deps are primitives (ids, year, month)
  useFocusEffect(
    useCallback(() => {
      let live = true;
      load(db).then((r) => live && setValue(r));
      return () => {
        live = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, v, key]),
  );
  return value;
}

export function money(minor: number, currency: string, opts: { sign?: boolean } = {}) {
  const value = minor / 10 ** exponentOf(currency);
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      signDisplay: opts.sign ? 'exceptZero' : 'auto',
      maximumFractionDigits: exponentOf(currency),
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(exponentOf(currency))}`;
  }
}

export function monthRange(year: number, month: number) {
  return { from: new Date(year, month, 1).getTime(), to: new Date(year, month + 1, 1).getTime() };
}

export function dayLabel(ms: number) {
  const d = new Date(ms);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}
