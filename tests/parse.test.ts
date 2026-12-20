/// <reference types="node" />
// Synthetic messages modelled on common bank formats. Add real (anonymized) messages here as they come in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, toMinor, type ParseResult } from '../src/parser/parse.ts';

const RECEIVED = new Date(2026, 11, 20, 14, 30).getTime();

type Case = { body: string; sender?: string; expect: Partial<Extract<ParseResult, { kind: 'transaction' }>> | { kind: string; reason?: string } };

const cases: Case[] = [
  // India — UPI / cards
  {
    sender: 'VM-HDFCBK',
    body: 'Sent Rs.450.00 From HDFC Bank A/C *1234 To SWIGGY On 20/12/26 Ref 634512345678 Not You? Call 18002586161',
    expect: { kind: 'transaction', direction: 'debit', amountMinor: 45000, currency: 'INR', last4: '1234', merchant: 'SWIGGY', ref: '634512345678' },
  },
  {
    sender: 'AD-SBIINB',
    body: 'Dear UPI user A/C X5678 debited by 1,250.50 on date 18Dec26 trf to ZOMATO Refno 401234567890. If not u? call 1800111109. -SBI',
    expect: { kind: 'unknown' }, // no currency token: must not guess an amount
  },
  {
    sender: 'JD-ICICIT',
    body: 'ICICI Bank Acct XX901 debited for Rs 2,999.00 on 15-Dec-26; AMAZON PAY credited. UPI:634599990000. Call 18002662 for dispute.',
    expect: { kind: 'transaction', direction: 'debit', amountMinor: 299900, last4: '901', ref: '634599990000' },
  },
  {
    sender: 'VK-KOTAKB',
    body: 'Received Rs.25,000.00 in your Kotak Bank a/c X4321 from ACME PAYROLL on 01-12-26. UPI Ref 412398765432.',
    expect: { kind: 'transaction', direction: 'credit', amountMinor: 2500000, last4: '4321', merchant: 'ACME PAYROLL' },
  },
  {
    sender: 'AX-AXISBK',
    body: 'INR 1,23,456.78 credited to A/c no. XX7788 on 19-12-2026 by NEFT. Avl Bal INR 2,00,000.00',
    expect: { kind: 'transaction', direction: 'credit', amountMinor: 12345678, balanceMinor: 20000000, last4: '7788' },
  },
  {
    sender: 'VM-HDFCBK',
    body: 'Avl bal Rs 12,000.00 after debit of Rs 500.00 from a/c XX1234 at DMART on 20-12-26',
    expect: { kind: 'transaction', direction: 'debit', amountMinor: 50000, balanceMinor: 1200000, merchant: 'DMART' },
  },
  {
    sender: 'VM-HDFCBK',
    body: 'Spent Rs.1,499 On HDFC Bank Card 4455 At NETFLIX On 2026-12-10:08:15:22. Not You? To Block+Reissue Call 18002586161',
    expect: { kind: 'transaction', direction: 'debit', amountMinor: 149900, last4: '4455', merchant: 'NETFLIX' },
  },
  {
    sender: 'VM-ICICIB',
    body: 'Refund of Rs 799.00 has been credited to your ICICI Bank Credit Card XX3344 from MYNTRA.',
    expect: { kind: 'transaction', direction: 'credit', amountMinor: 79900, merchant: 'MYNTRA' },
  },
  // Kenya — M-Pesa
  {
    sender: 'MPESA',
    body: 'QAB1CD2EF3 Confirmed. Ksh1,000.00 sent to JOHN DOE 0712345678 on 12/12/26 at 10:15 AM. New M-PESA balance is Ksh5,432.10. Transaction cost, Ksh13.00.',
    expect: { kind: 'transaction', direction: 'debit', amountMinor: 100000, currency: 'KES', ref: 'QAB1CD2EF3', balanceMinor: 543210, merchant: 'JOHN DOE' },
  },
  {
    sender: 'MPESA',
    body: 'RKX9ZZ1Y2Q Confirmed.You have received Ksh2,500.00 from JANE WANJIRU 0722000000 on 11/12/26 at 6:05 PM New M-PESA balance is Ksh7,932.10.',
    expect: { kind: 'transaction', direction: 'credit', amountMinor: 250000, currency: 'KES', ref: 'RKX9ZZ1Y2Q' },
  },
  // US
  {
    sender: '24273',
    body: 'Chase: You made a $42.17 transaction with STARBUCKS on 12/05/2026 with your card ending in 9876.',
    expect: { kind: 'unknown' }, // no direction word: goes to review rather than a guess
  },
  {
    sender: '24273',
    body: 'A $1,200.00 direct deposit was credited to your account ending in 1111 on 12/01/2026.',
    expect: { kind: 'transaction', direction: 'credit', amountMinor: 120000, currency: 'USD', last4: '1111' },
  },
  // UAE / Gulf
  {
    sender: 'ENBD',
    body: 'Purchase of AED 85.50 with Debit Card ending 2468 at CARREFOUR DUBAI. Avl Balance is AED 3,210.00',
    expect: { kind: 'transaction', direction: 'debit', amountMinor: 8550, currency: 'AED', last4: '2468', balanceMinor: 321000 },
  },
  {
    sender: 'NBK',
    body: 'KWD 12.500 debited from your account ending 1357 at TALABAT.',
    expect: { kind: 'transaction', direction: 'debit', amountMinor: 12500, currency: 'KWD' },
  },
  // Must be ignored
  { body: '123456 is your OTP for txn of Rs 2,000 at AMAZON. Do not share it with anyone.', expect: { kind: 'ignore', reason: 'otp' } },
  { body: 'Your txn of Rs 999 at FLIPKART was declined due to insufficient funds.', expect: { kind: 'ignore', reason: 'declined' } },
  { body: 'RAHUL has requested money of Rs 300 from you on Google Pay. Pay now.', expect: { kind: 'ignore', reason: 'request' } },
  { body: 'Congratulations! You are pre-approved for a personal loan up to Rs 5,00,000. Apply now.', expect: { kind: 'ignore', reason: 'promo' } },
  { body: 'Your A/c XX1234 balance is Rs 10,500.00 as on 20-12-26.', expect: { kind: 'ignore', reason: 'balance_only' } },
  { body: 'Hey, are we still meeting at 7?', expect: { kind: 'unknown' } },
];

for (const c of cases) {
  test(c.body.slice(0, 60), () => {
    const r = parse({ sender: c.sender ?? '', body: c.body, receivedAt: RECEIVED });
    for (const [k, v] of Object.entries(c.expect)) {
      assert.equal((r as Record<string, unknown>)[k], v, `${k} in: ${JSON.stringify(r)}`);
    }
  });
}

test('dates: body date is used, same-day keeps receive time, impossible dates fall back', () => {
  const at = (body: string) => (parse({ sender: '', body, receivedAt: RECEIVED }) as { occurredAt: number }).occurredAt;
  assert.equal(new Date(at('Rs 10 debited from a/c XX1 on 15-Dec-26')).getDate(), 15);
  assert.equal(at('Rs 10 debited from a/c XX1 on 20/12/26'), RECEIVED);
  assert.equal(at('Rs 10 debited from a/c XX1 on 31/02/26'), RECEIVED);
  const us = new Date(at('$10 debited on 12/05/2026'));
  assert.equal([us.getMonth(), us.getDate()].join(), '11,5');
});

test('toMinor never uses floats', () => {
  assert.equal(toMinor('0.29', 'USD'), 29);
  assert.equal(toMinor('1,23,456.5', 'INR'), 12345650);
  assert.equal(toMinor('12.5', 'KWD'), 12500);
});
