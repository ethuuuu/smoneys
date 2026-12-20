// All SQL lives here. `Db` is the subset of expo-sqlite's SQLiteDatabase we use, so tests can run on node:sqlite.
import { categorize, DEFAULT_CATEGORIES } from '../parser/categorize.ts';
import { parse, type Direction } from '../parser/parse.ts';

type Param = string | number | null;
export interface Db {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: Param[]): Promise<{ lastInsertRowId: number; changes: number }>;
  getAllAsync<T>(sql: string, params: Param[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, params: Param[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

export type Source = 'android_sms' | 'android_inbox' | 'paste' | 'manual';
export type Incoming = { source: Source; sender: string; body: string; receivedAt: number };

export type Transaction = {
  id: number;
  raw_message_id: number | null;
  account_id: number | null;
  account_name: string | null;
  category_id: number;
  category: string;
  color: string;
  direction: Direction;
  amount_minor: number;
  currency: string;
  merchant: string | null;
  occurred_at: number;
  status: 'confirmed' | 'needs_review' | 'ignored';
  note: string | null;
  body: string | null;
};

export type Category = { id: number; name: string; kind: 'expense' | 'income'; color: string };
export type RawRow = { id: number; sender: string; body: string; received_at: number };

const REVIEW_BELOW = 0.7;

export async function migrate(db: Db) {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  if ((row?.user_version ?? 0) >= 1) return;
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE raw_messages (
      id INTEGER PRIMARY KEY,
      source TEXT NOT NULL,
      sender TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      received_at INTEGER NOT NULL,
      parse_status TEXT NOT NULL DEFAULT 'pending', -- pending | parsed | ignored | unknown | dismissed
      UNIQUE (sender, body)                          -- same SMS from live receiver and inbox import = one row
    );
    CREATE TABLE accounts (id INTEGER PRIMARY KEY, key TEXT UNIQUE NOT NULL, name TEXT NOT NULL);
    CREATE TABLE categories (id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, color TEXT NOT NULL);
    CREATE TABLE transactions (
      id INTEGER PRIMARY KEY,
      raw_message_id INTEGER REFERENCES raw_messages(id),
      account_id INTEGER REFERENCES accounts(id),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      direction TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      merchant TEXT,
      occurred_at INTEGER NOT NULL,
      balance_after_minor INTEGER,
      bank_ref TEXT,
      status TEXT NOT NULL,
      note TEXT,
      UNIQUE (account_id, bank_ref)                  -- bank sends two SMS for one payment = one row
    );
    CREATE INDEX tx_time ON transactions (occurred_at);
    CREATE TABLE category_rules (pattern TEXT PRIMARY KEY, category_id INTEGER NOT NULL REFERENCES categories(id));
    PRAGMA user_version = 1;
  `);
  for (const c of DEFAULT_CATEGORIES) {
    await db.runAsync('INSERT INTO categories (name, kind, color) VALUES (?, ?, ?)', [c.name, c.kind, c.color]);
  }
}

// "VM-HDFCBK-S" → "HDFCBK"; a phone number or short code says nothing about the bank → "".
export function institutionOf(sender: string): string {
  if (!/[a-z]/i.test(sender)) return '';
  return sender.replace(/^[A-Z]{2}-/i, '').replace(/-[A-Z]$/i, '').toUpperCase();
}

export async function ingest(db: Db, messages: Incoming[]): Promise<number> {
  let added = 0;
  await db.withTransactionAsync(async () => {
    for (const m of messages) {
      const r = await db.runAsync(
        'INSERT OR IGNORE INTO raw_messages (source, sender, body, received_at) VALUES (?, ?, ?, ?)',
        [m.source, m.sender, m.body, m.receivedAt],
      );
      added += r.changes;
    }
  });
  return added;
}

async function categoryId(db: Db, name: string): Promise<number> {
  const row = await db.getFirstAsync<{ id: number }>('SELECT id FROM categories WHERE name = ?', [name]);
  return row!.id;
}

async function accountId(db: Db, sender: string, last4: string | undefined): Promise<number | null> {
  const inst = institutionOf(sender);
  if (!inst && !last4) return null;
  const key = `${inst}|${last4 ?? ''}`;
  const name = [inst || 'Account', last4 && `••${last4}`].filter(Boolean).join(' ');
  await db.runAsync('INSERT OR IGNORE INTO accounts (key, name) VALUES (?, ?)', [key, name]);
  return (await db.getFirstAsync<{ id: number }>('SELECT id FROM accounts WHERE key = ?', [key]))!.id;
}

/** Parses every pending raw message into a transaction. Safe to call repeatedly. */
export async function processPending(db: Db): Promise<{ added: number; review: number }> {
  let added = 0;
  let review = 0;
  const rules = await db.getAllAsync<{ pattern: string; category: string }>(
    'SELECT r.pattern, c.name AS category FROM category_rules r JOIN categories c ON c.id = r.category_id',
    [],
  );
  const pending = await db.getAllAsync<RawRow>(
    "SELECT id, sender, body, received_at FROM raw_messages WHERE parse_status = 'pending' ORDER BY received_at",
    [],
  );
  await db.withTransactionAsync(async () => {
    for (const raw of pending) {
      const p = parse({ sender: raw.sender, body: raw.body, receivedAt: raw.received_at });
      if (p.kind !== 'transaction') {
        await db.runAsync('UPDATE raw_messages SET parse_status = ? WHERE id = ?', [p.kind === 'ignore' ? 'ignored' : 'unknown', raw.id]);
        continue;
      }
      const cat = await categoryId(db, categorize(p.direction, p.merchant, raw.body, rules));
      const acc = await accountId(db, raw.sender, p.last4);
      const status = p.confidence < REVIEW_BELOW ? 'needs_review' : 'confirmed';
      const r = await db.runAsync(
        `INSERT OR IGNORE INTO transactions
          (raw_message_id, account_id, category_id, direction, amount_minor, currency, merchant, occurred_at, balance_after_minor, bank_ref, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [raw.id, acc, cat, p.direction, p.amountMinor, p.currency, p.merchant ?? null, p.occurredAt, p.balanceMinor ?? null, p.ref ?? null, status],
      );
      await db.runAsync("UPDATE raw_messages SET parse_status = 'parsed' WHERE id = ?", [raw.id]);
      added += r.changes;
      if (r.changes && status === 'needs_review') review++;
    }
  });
  return { added, review };
}

const TX_SELECT = `
  SELECT t.*, c.name AS category, c.color, a.name AS account_name, m.body
  FROM transactions t
  JOIN categories c ON c.id = t.category_id
  LEFT JOIN accounts a ON a.id = t.account_id
  LEFT JOIN raw_messages m ON m.id = t.raw_message_id`;

export function listTransactions(db: Db, opts: { status?: Transaction['status']; from?: number; to?: number; limit?: number } = {}) {
  const where = [opts.status ? 't.status = ?' : "t.status != 'ignored'"];
  const params: Param[] = opts.status ? [opts.status] : [];
  if (opts.from !== undefined) where.push('t.occurred_at >= ?'), params.push(opts.from);
  if (opts.to !== undefined) where.push('t.occurred_at < ?'), params.push(opts.to);
  params.push(opts.limit ?? 1000);
  return db.getAllAsync<Transaction>(`${TX_SELECT} WHERE ${where.join(' AND ')} ORDER BY t.occurred_at DESC LIMIT ?`, params);
}

export function getTransaction(db: Db, id: number) {
  return db.getFirstAsync<Transaction>(`${TX_SELECT} WHERE t.id = ?`, [id]);
}

export function listCategories(db: Db) {
  return db.getAllAsync<Category>('SELECT * FROM categories ORDER BY kind DESC, id', []);
}

export async function updateTransaction(
  db: Db,
  id: number,
  patch: { categoryId: number; direction: Direction; amountMinor: number; merchant: string | null; note: string | null },
  rememberMerchant: boolean,
) {
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "UPDATE transactions SET category_id = ?, direction = ?, amount_minor = ?, merchant = ?, note = ?, status = 'confirmed' WHERE id = ?",
      [patch.categoryId, patch.direction, patch.amountMinor, patch.merchant, patch.note, id],
    );
    const merchant = patch.merchant?.trim().toLowerCase();
    if (rememberMerchant && merchant) {
      await db.runAsync('INSERT OR REPLACE INTO category_rules (pattern, category_id) VALUES (?, ?)', [merchant, patch.categoryId]);
      // Also fix earlier transactions from this merchant that nobody has reviewed yet.
      await db.runAsync("UPDATE transactions SET category_id = ? WHERE lower(merchant) = ? AND status = 'needs_review'", [
        patch.categoryId,
        merchant,
      ]);
    }
  });
}

export function setStatus(db: Db, id: number, status: Transaction['status']) {
  return db.runAsync('UPDATE transactions SET status = ? WHERE id = ?', [status, id]);
}

export async function addManual(
  db: Db,
  t: { direction: Direction; amountMinor: number; currency: string; categoryId: number; merchant: string | null; note: string | null; occurredAt: number; rawMessageId?: number },
) {
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO transactions (raw_message_id, category_id, direction, amount_minor, currency, merchant, occurred_at, status, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'confirmed', ?)`,
      [t.rawMessageId ?? null, t.categoryId, t.direction, t.amountMinor, t.currency, t.merchant, t.occurredAt, t.note],
    );
    if (t.rawMessageId) await db.runAsync("UPDATE raw_messages SET parse_status = 'parsed' WHERE id = ?", [t.rawMessageId]);
  });
}

export function listUnparsed(db: Db) {
  return db.getAllAsync<RawRow>(
    "SELECT id, sender, body, received_at FROM raw_messages WHERE parse_status = 'unknown' ORDER BY received_at DESC LIMIT 200",
    [],
  );
}

export function getRaw(db: Db, id: number) {
  return db.getFirstAsync<RawRow>('SELECT id, sender, body, received_at FROM raw_messages WHERE id = ?', [id]);
}

export function dismissRaw(db: Db, id: number) {
  return db.runAsync("UPDATE raw_messages SET parse_status = 'dismissed' WHERE id = ?", [id]);
}

/** Most used currency, so totals never add up different currencies. */
export async function primaryCurrency(db: Db): Promise<string | null> {
  const row = await db.getFirstAsync<{ currency: string }>(
    "SELECT currency FROM transactions WHERE status != 'ignored' GROUP BY currency ORDER BY count(*) DESC LIMIT 1",
    [],
  );
  return row?.currency ?? null;
}

export async function monthSummary(db: Db, from: number, to: number, currency: string) {
  const base =
    "FROM transactions t JOIN categories c ON c.id = t.category_id WHERE t.status != 'ignored' AND t.currency = ? AND t.occurred_at >= ? AND t.occurred_at < ?";
  const totals = await db.getFirstAsync<{ income: number | null; expense: number | null }>(
    `SELECT sum(CASE WHEN direction = 'credit' THEN amount_minor END) AS income,
            sum(CASE WHEN direction = 'debit' THEN amount_minor END) AS expense ${base}`,
    [currency, from, to],
  );
  const byCategory = await db.getAllAsync<{ name: string; color: string; total: number }>(
    `SELECT c.name, c.color, sum(t.amount_minor) AS total ${base} AND t.direction = 'debit' GROUP BY c.id ORDER BY total DESC`,
    [currency, from, to],
  );
  return { income: totals?.income ?? 0, expense: totals?.expense ?? 0, byCategory };
}

export async function reviewCount(db: Db): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(
    "SELECT (SELECT count(*) FROM transactions WHERE status = 'needs_review') + (SELECT count(*) FROM raw_messages WHERE parse_status = 'unknown') AS n",
    [],
  );
  return row?.n ?? 0;
}

/** Newest SMS already stored, so the inbox import only reads newer messages. */
export async function lastSmsAt(db: Db): Promise<number> {
  const row = await db.getFirstAsync<{ t: number | null }>("SELECT max(received_at) AS t FROM raw_messages WHERE source LIKE 'android%'", []);
  return row?.t ?? 0;
}
