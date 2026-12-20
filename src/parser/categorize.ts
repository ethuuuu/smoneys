import type { Direction } from './parse.ts';

export const DEFAULT_CATEGORIES: { name: string; kind: 'expense' | 'income'; color: string }[] = [
  { name: 'Food & Dining', kind: 'expense', color: '#E8590C' },
  { name: 'Groceries', kind: 'expense', color: '#2F9E44' },
  { name: 'Transport', kind: 'expense', color: '#1971C2' },
  { name: 'Shopping', kind: 'expense', color: '#C2255C' },
  { name: 'Bills & Utilities', kind: 'expense', color: '#6741D9' },
  { name: 'Entertainment', kind: 'expense', color: '#F08C00' },
  { name: 'Health', kind: 'expense', color: '#0C8599' },
  { name: 'Rent', kind: 'expense', color: '#5C940D' },
  { name: 'Transfers Out', kind: 'expense', color: '#868E96' },
  { name: 'Uncategorized', kind: 'expense', color: '#ADB5BD' },
  { name: 'Salary', kind: 'income', color: '#2B8A3E' },
  { name: 'Refunds', kind: 'income', color: '#0B7285' },
  { name: 'Other Income', kind: 'income', color: '#5F3DC4' },
];

const KEYWORDS: [RegExp, string][] = [
  [/swiggy|zomato|uber\s?eats|talabat|starbucks|domino|mcdonald|kfc|pizza|cafe|restaurant|glovo|jumia\s?food/i, 'Food & Dining'],
  [/dmart|bigbasket|blinkit|zepto|grofers|carrefour|lulu|naivas|quickmart|walmart|kroger|supermarket|grocery/i, 'Groceries'],
  [/uber|ola|lyft|rapido|bolt|metro|irctc|petrol|fuel|shell|indian\s?oil|hpcl|bpcl|parking|fastag/i, 'Transport'],
  [/amazon|flipkart|myntra|ajio|meesho|noon|jumia|target|ikea|nykaa/i, 'Shopping'],
  [/airtel|jio|vodafone|vi\s|safaricom|kplc|electric|bescom|water|gas|broadband|dth|tata\s?play|recharge|insurance|lic/i, 'Bills & Utilities'],
  [/netflix|spotify|prime\s?video|hotstar|youtube|bookmyshow|pvr|steam|playstation/i, 'Entertainment'],
  [/pharma|apollo|medplus|hospital|clinic|1mg|netmeds|doctor|lab/i, 'Health'],
  [/\brent\b|nobroker|landlord/i, 'Rent'],
];

export function categorize(
  direction: Direction,
  merchant: string | undefined,
  body: string,
  rules: { pattern: string; category: string }[],
): string {
  const m = (merchant ?? '').toLowerCase();
  const rule = m && rules.find((r) => r.pattern === m);
  if (rule) return rule.category;
  if (direction === 'credit') {
    if (/salary|payroll|sal\s+cr/i.test(body + ' ' + m)) return 'Salary';
    if (/refund|reversed|reversal|cashback/i.test(body)) return 'Refunds';
    return 'Other Income';
  }
  for (const [re, cat] of KEYWORDS) if (re.test(m)) return cat;
  return 'Uncategorized';
}
