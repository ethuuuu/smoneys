// Turns one bank/wallet SMS into a transaction. Pure function: no I/O, so it runs under `node --test`.

export type Direction = 'debit' | 'credit';

export type ParsedTransaction = {
  kind: 'transaction';
  direction: Direction;
  amountMinor: number;
  currency: string;
  merchant?: string;
  last4?: string;
  balanceMinor?: number;
  ref?: string;
  occurredAt: number;
  confidence: number;
};

export type ParseResult =
  | ParsedTransaction
  | { kind: 'ignore'; reason: 'otp' | 'promo' | 'declined' | 'request' | 'balance_only' }
  | { kind: 'unknown' };

export type RawMessage = { sender: string; body: string; receivedAt: number };

const CURRENCIES: [RegExp, string][] = [
  [/^(?:rs\.?|inr|₹)$/i, 'INR'],
  [/^(?:ksh\.?|kes)$/i, 'KES'],
  [/^(?:ngn|₦)$/i, 'NGN'],
  [/^(?:usd|\$)$/i, 'USD'],
  [/^(?:eur|€)$/i, 'EUR'],
  [/^(?:gbp|£)$/i, 'GBP'],
];
// Currencies whose minor unit is not 2 digits.
const EXPONENT: Record<string, number> = { KWD: 3, BHD: 3, OMR: 3, JPY: 0 };

const CUR = String.raw`(?:rs\.?|inr|₹|ksh\.?|kes|ngn|₦|aed|usd|\$|eur|€|gbp|£|zar|kwd|bhd|omr|sar|qar)`;
const NUM = String.raw`(\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:\.\d+)?)`;
const MONEY = new RegExp(String.raw`(?<![a-z])(${CUR})\s*${NUM}|${NUM}\s*(${CUR})(?![a-z])`, 'gi');
const BALANCE = new RegExp(
  String.raw`\b(?:avl\.?|avail\.?|available|clear|closing|total|new)?\s*(?:[a-z-]+\s+)?bal(?:ance)?\b[\s:.\-]*(?:is\s*)?(?:${CUR})\s*${NUM}`,
  'gi',
);

const OTP = /\b(?:otp|one[\s-]time\s+password|verification\s+code|do\s+not\s+share)\b/i;
const DECLINED = /\b(?:declined|failed|unsuccessful|could\s+not\s+be\s+processed|insufficient\s+(?:funds|balance))\b/i;
const REQUEST = /\b(?:has\s+requested|collect\s+request|payment\s+request)\b/i;
const PROMO = /\b(?:offer|cashback\s+up\s+to|pre-?approved|apply\s+now|congratulations|limited\s+period|you\s+have\s+won|eligible\s+for)\b/i;
const DEBIT = /\b(?:debited|debit\s+of|spent|paid|withdrawn|withdrawal|sent|purchase|transferred\s+to|deducted|charged|dr)\b/gi;
const CREDIT = /\b(?:credited|received|deposited|refund(?:ed)?|reversed|cr|added)\b/gi;
const LAST4 = /\b(?:a\/c|ac|acct|account|card)(?:\s*no\.?)?\s*(?:ending\s*(?:with|in)?\s*)?[x*.\s]*(\d{3,4})\b/i;
const REF = /\b(?:ref(?:erence)?|txn|utr|upi)(?:\s*(?:no|id|#)\.?)?[\s:.\-#]*((?=[a-z0-9]*\d)[a-z0-9]{6,})/i;
const MPESA_REF = /^([A-Z0-9]{10})\s+confirmed/i;
const MERCHANT = /\b(?:at|to|from|vpa|towards|info:?)\s+([a-z0-9@&._'*\- ]{2,40}?)(?=\s+(?:on|ref|via|using|upi|avl|for|at|is|with|dated)\b|[.,;:]|\s*$)/gi;
const NOT_MERCHANT = /^(?:(?:your|you|the|a\/c|ac|acct|account|card|bank|rs|inr)\b|\d)/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function currencyOf(token: string): string {
  const t = token.trim();
  for (const [re, code] of CURRENCIES) if (re.test(t)) return code;
  return t.toUpperCase();
}

export function exponentOf(currency: string): number {
  return EXPONENT[currency] ?? 2;
}

// String → integer minor units without floats ("1,23,456.5" INR → 12345650).
export function toMinor(num: string, currency: string): number {
  const exp = exponentOf(currency);
  const [whole, frac = ''] = num.replace(/,/g, '').split('.');
  const fracPart = (frac + '0'.repeat(exp)).slice(0, exp);
  return Number(whole) * 10 ** exp + (exp ? Number(fracPart) : 0);
}

type Money = { amountMinor: number; currency: string; index: number };

function findMoney(text: string): Money[] {
  const out: Money[] = [];
  for (const m of text.matchAll(MONEY)) {
    const cur = currencyOf(m[1] ?? m[4]);
    const num = m[2] ?? m[3];
    out.push({ amountMinor: toMinor(num, cur), currency: cur, index: m.index! });
  }
  return out;
}

// Cheap pre-filter: only messages that mention money are worth storing. Kotlin uses the same pattern.
export function hasMoney(body: string): boolean {
  return findMoney(body).length > 0;
}

function nearestWord(re: RegExp, text: string, index: number): number {
  let best = Infinity;
  for (const m of text.matchAll(re)) best = Math.min(best, Math.abs(m.index! - index));
  return best;
}

// Day-first unless the currency is USD (US banks write month first).
function parseDate(body: string, currency: string, receivedAt: number): number {
  let y: number | undefined, mo: number | undefined, d: number | undefined;
  let m = body.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (d === undefined && (m = body.match(/\b(\d{1,2})[\s\-/]?([a-z]{3})[a-z]*[\s\-/,]*(\d{2,4})\b/i))) {
    const idx = MONTHS.indexOf(m[2].toLowerCase());
    if (idx >= 0) [d, mo, y] = [+m[1], idx + 1, +m[3]];
  }
  if (d === undefined && (m = body.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/))) {
    [d, mo, y] = currency === 'USD' ? [+m[2], +m[1], +m[3]] : [+m[1], +m[2], +m[3]];
  }
  if (d === undefined || mo === undefined || y === undefined) return receivedAt;
  if (y < 100) y += 2000;
  const received = new Date(receivedAt);
  const date = new Date(y, mo - 1, d, received.getHours(), received.getMinutes());
  if (date.getMonth() !== mo - 1 || date.getDate() !== d) return receivedAt; // e.g. 31/02
  if (date.getTime() > receivedAt + 86_400_000) return receivedAt; // future date = misread
  if (date.toDateString() === received.toDateString()) return receivedAt; // keep exact time
  return date.getTime();
}

function findMerchant(text: string): string | undefined {
  for (const m of text.matchAll(MERCHANT)) {
    const name = m[1].trim().replace(/\s+\d{9,}$/, ''); // drop trailing phone numbers
    if (name.length >= 2 && !NOT_MERCHANT.test(name)) return name;
  }
  return undefined;
}

export function parse(msg: RawMessage): ParseResult {
  const body = msg.body.replace(/\s+/g, ' ').trim();
  if (OTP.test(body)) return { kind: 'ignore', reason: 'otp' };
  if (REQUEST.test(body)) return { kind: 'ignore', reason: 'request' };
  if (DECLINED.test(body)) return { kind: 'ignore', reason: 'declined' };
  if (PROMO.test(body) && !/\b(?:debited|credited|spent|sent|received)\b/i.test(body)) {
    return { kind: 'ignore', reason: 'promo' };
  }

  // Read the balance first and blank it out, so it is never taken as the amount.
  let balanceMinor: number | undefined;
  const text = body.replace(BALANCE, (match) => {
    const money = findMoney(match)[0];
    if (money && balanceMinor === undefined) balanceMinor = money.amountMinor;
    return ' '.repeat(match.length);
  });

  const money = findMoney(text);
  if (!money.length) return balanceMinor !== undefined ? { kind: 'ignore', reason: 'balance_only' } : { kind: 'unknown' };

  // The amount is the money mention closest to a debit/credit word; that word sets the direction.
  let best: { m: Money; dir: Direction; dist: number } | undefined;
  for (const m of money) {
    const dd = nearestWord(DEBIT, text, m.index);
    const cd = nearestWord(CREDIT, text, m.index);
    const dist = Math.min(dd, cd);
    if (dist !== Infinity && (!best || dist < best.dist)) best = { m, dir: dd <= cd ? 'debit' : 'credit', dist };
  }
  if (!best) return { kind: 'unknown' };
  const { m, dir } = best;

  const last4 = body.match(LAST4)?.[1];
  const ref = (body.match(MPESA_REF) ?? body.match(REF))?.[1]?.toUpperCase();
  const merchant = findMerchant(text);
  const confidence = Math.min(
    1,
    0.6 + (last4 ? 0.1 : 0) + (merchant ? 0.15 : 0) + (ref ? 0.1 : 0) + (balanceMinor !== undefined ? 0.05 : 0),
  );

  return {
    kind: 'transaction',
    direction: dir,
    amountMinor: m.amountMinor,
    currency: m.currency,
    merchant,
    last4,
    balanceMinor,
    ref,
    occurredAt: parseDate(body, m.currency, msg.receivedAt),
    confidence,
  };
}
