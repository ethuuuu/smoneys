/// <reference types="node" />
// Runs the real SQL on Node's built-in SQLite through the same `Db` interface the app uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import * as repo from '../src/db/repo.ts';

function memoryDb(): repo.Db {
  const d = new DatabaseSync(':memory:');
  return {
    execAsync: async (sql) => d.exec(sql),
    runAsync: async (sql, p) => {
      const r = d.prepare(sql).run(...p);
      return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
    },
    getAllAsync: async (sql, p) => d.prepare(sql).all(...p) as never,
    getFirstAsync: async (sql, p) => (d.prepare(sql).get(...p) ?? null) as never,
    withTransactionAsync: async (task) => {
      d.exec('BEGIN');
      try {
        await task();
        d.exec('COMMIT');
      } catch (e) {
        d.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

const T = new Date(2026, 11, 20, 10).getTime();
const sms = (body: string, at = T): repo.Incoming => ({ source: 'android_sms', sender: 'VM-HDFCBK', body, receivedAt: at });

test('same SMS twice and two SMS for one payment both count once', async () => {
  const db = memoryDb();
  await repo.migrate(db);
  await repo.migrate(db); // second run is a no-op
  const a = 'Sent Rs.450.00 From HDFC Bank A/C *1234 To SWIGGY On 20/12/26 Ref 634512345678';
  assert.equal(await repo.ingest(db, [sms(a), sms(a, T + 60_000)]), 1);
  await repo.ingest(db, [sms('Rs 450.00 debited from A/c XX1234 to SWIGGY. UPI Ref 634512345678', T + 5000)]);
  assert.deepEqual(await repo.processPending(db), { added: 1, review: 0 });
  assert.deepEqual(await repo.processPending(db), { added: 0, review: 0 });

  const [tx] = await repo.listTransactions(db);
  assert.equal(tx.category, 'Food & Dining');
  assert.equal(tx.account_name, 'HDFCBK ••1234');
  assert.equal(repo.institutionOf('24273'), '');
});

test('month totals, review queue and learned category rules', async () => {
  const db = memoryDb();
  await repo.migrate(db);
  await repo.ingest(db, [
    sms('Received Rs.25,000.00 in your a/c X1234 from ACME PAYROLL. Salary credit Ref 412398765432'),
    sms('Rs 300.00 debited from a/c XX1234 at CHAI POINT on 20-12-26 Ref 111122223333'),
    sms('Rs 120.00 spent'), // low confidence → review
    sms('Your parcel worth Rs 999 is out for delivery'), // money but no direction → unparsed
    sms('123456 is your OTP for Rs 10'), // ignored
  ]);
  await repo.processPending(db);
  assert.equal(await repo.reviewCount(db), 2);

  const from = new Date(2026, 11, 1).getTime();
  const to = new Date(2027, 0, 1).getTime();
  const s = await repo.monthSummary(db, from, to, 'INR');
  assert.equal(s.income, 2_500_000);
  assert.equal(s.expense, 42_000);

  const chai = (await repo.listTransactions(db)).find((t) => t.merchant === 'CHAI POINT')!;
  const food = (await repo.listCategories(db)).find((c) => c.name === 'Food & Dining')!;
  await repo.updateTransaction(db, chai.id, { categoryId: food.id, direction: 'debit', amountMinor: 30000, merchant: 'CHAI POINT', note: null }, true);
  await repo.ingest(db, [sms('Rs 80.00 debited from a/c XX1234 at CHAI POINT on 20-12-26 Ref 999988887777', T + 1)]);
  await repo.processPending(db);
  const again = (await repo.listTransactions(db)).filter((t) => t.merchant === 'CHAI POINT');
  assert.deepEqual(again.map((t) => t.category), ['Food & Dining', 'Food & Dining']);
});
