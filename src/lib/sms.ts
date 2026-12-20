import { requireOptionalNativeModule, type NativeModule } from 'expo';
import { PermissionsAndroid, Platform } from 'react-native';

import { ingest, lastSmsAt, processPending, type Db } from '@/db/repo';
import { hasMoney } from '@/parser/parse';

type Sms = { sender: string; body: string; receivedAt: number };
declare class SmsIntake extends NativeModule<{ onSms: () => void }> {
  drainQueue(): Sms[];
  readInbox(since: number): Promise<Sms[]>;
}

const native = Platform.OS === 'android' ? requireOptionalNativeModule<SmsIntake>('SmsIntake') : null;
export const smsSupported = native !== null;

const DAY = 86_400_000;
const FIRST_IMPORT_DAYS = 90;
const OVERLAP_DAYS = 3; // re-read recent inbox each sync; duplicates are dropped by UNIQUE(sender, body)

// Literal names: PermissionsAndroid.PERMISSIONS is undefined off Android, and routes are also evaluated for web at export.
const PERMS: Parameters<typeof PermissionsAndroid.requestMultiple>[0] = ['android.permission.READ_SMS', 'android.permission.RECEIVE_SMS'];

export async function hasSmsPermission(): Promise<boolean> {
  if (!native) return false;
  const got = await Promise.all(PERMS.map((p) => PermissionsAndroid.check(p)));
  return got.every(Boolean);
}

export async function requestSmsPermission(): Promise<'granted' | 'denied' | 'blocked'> {
  if (!native) return 'denied';
  const res = await PermissionsAndroid.requestMultiple(PERMS);
  const values = PERMS.map((p) => res[p]);
  if (values.every((v) => v === PermissionsAndroid.RESULTS.GRANTED)) return 'granted';
  return values.includes(PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) ? 'blocked' : 'denied';
}

// Every write path runs through this chain, so two syncs never parse the same pending rows at once.
let chain: Promise<unknown> = Promise.resolve();
function serial<T>(job: () => Promise<T>): Promise<T> {
  const p = chain.then(job);
  chain = p.catch(() => undefined);
  return p;
}

/** Pulls new SMS (live queue + recent inbox) into the DB and parses them. */
export function syncSms(db: Db, opts: { fullRescan?: boolean } = {}) {
  return serial(() => doSync(db, opts));
}

/** Pasted text: messages separated by blank lines (or one per line). */
export function importPasted(db: Db, text: string) {
  return serial(async () => {
    let chunks = text.split(/\n\s*\n/);
    if (chunks.length === 1) chunks = text.split('\n');
    const msgs = chunks.map((c) => c.trim()).filter(hasMoney);
    const stored = await ingest(
      db,
      msgs.map((body) => ({ source: 'paste' as const, sender: '', body, receivedAt: Date.now() })),
    );
    const parsed = await processPending(db);
    return { found: msgs.length, stored, ...parsed };
  });
}

async function doSync(db: Db, opts: { fullRescan?: boolean }) {
  if (native && (await hasSmsPermission())) {
    const last = opts.fullRescan ? 0 : await lastSmsAt(db);
    const since = last ? last - OVERLAP_DAYS * DAY : Date.now() - FIRST_IMPORT_DAYS * DAY;
    const queued = native.drainQueue();
    const inbox = await native.readInbox(since);
    await ingest(db, [
      ...queued.map((m) => ({ ...m, source: 'android_sms' as const })),
      ...inbox.map((m) => ({ ...m, source: 'android_inbox' as const })),
    ]);
  }
  return processPending(db);
}

export function onIncomingSms(cb: () => void) {
  const sub = native?.addListener('onSms', cb);
  return () => sub?.remove();
}
