# smoneys — Build Plan

An expense and income tracker that turns bank and wallet transaction SMS into categorized transactions, on iOS and Android.

---

## 0. The constraint that shapes everything

**iOS does not let any third-party app read SMS.** No API, permission or entitlement exists for it. Android does allow it, but Google Play only approves SMS permissions for a short list of use cases.

| | Android | iOS |
|---|---|---|
| Read inbox history | Yes, with `READ_SMS` | Impossible |
| Real-time new SMS | Yes, with `RECEIVE_SMS` (BroadcastReceiver) | Not directly. **Shortcuts "Message" automation** can pass each incoming message to the app |
| Store policy | Play: SMS permissions need a Permissions Declaration Form. "SMS-based money management" is an allowed exception, but review is strict | App Store: fine, because the user sets up the automation themselves |
| Fallback | NotificationListenerService (reads SMS-app notifications, no SMS permission) | Share sheet / paste text / manual entry |

So the design is:

1. **One shared core** (parser, database, UI) in TypeScript.
2. **Two thin native "intake" adapters** that only capture raw message text and drop it into a queue.
3. The app parses the queue when it runs. The native code never parses.

```
Android SMS ──► BroadcastReceiver ────────────────────────────────┐
Android inbox ► ContentResolver ──────────────────────────────────┤
iOS message ──► Shortcuts automation ─► App Intent "Log Message" ─┼──► raw_messages queue ──► TS parser ──► transactions
Paste / share / manual ───────────────────────────────────────────┘    (SQLite in App Group)
```

---

## 1. Tech stack

| Layer | Choice | Why |
|---|---|---|
| App | **React Native + Expo (latest SDK), dev builds** (not Expo Go) | One codebase, and custom native modules are still easy via the Expo Modules API |
| Language | TypeScript (app + parser), Kotlin (Android intake), Swift (iOS App Intent) | Native code kept to about 300 lines total |
| Storage | `expo-sqlite`, local-first, no server in v1 | Financial data stays on the phone. No backend to secure, no running cost |
| Navigation | `expo-router` | Default for Expo |
| Charts | `victory-native` or `react-native-gifted-charts` | Pick one, don't build charts by hand |
| Security | `expo-local-authentication` (app lock), `expo-secure-store` (DB key) | |
| Export | CSV via `expo-file-system` + `expo-sharing` | |
| Tests | Jest for the parser (fixture corpus), Maestro for E2E on both platforms | |
| Builds | EAS Build + EAS Submit | Handles signing for both stores |

**Not in v1:** cloud sync, accounts or login, bank APIs (Plaid etc.), LLM parsing. Each is listed under Later.

---

## 2. Data model (SQLite)

```sql
raw_messages (
  id            INTEGER PRIMARY KEY,
  source        TEXT NOT NULL,        -- 'android_sms' | 'android_inbox' | 'android_notif' | 'ios_shortcut' | 'paste' | 'share'
  sender        TEXT,                 -- e.g. 'VK-HDFCBK'
  body          TEXT NOT NULL,
  received_at   INTEGER NOT NULL,     -- unix ms
  hash          TEXT UNIQUE NOT NULL, -- sha256(sender|body|received_at to the minute): stops double intake
  parse_status  TEXT NOT NULL DEFAULT 'pending' -- pending | parsed | ignored | failed
);

accounts (id INTEGER PRIMARY KEY, name TEXT, institution TEXT, last4 TEXT, currency TEXT);

categories (
  id INTEGER PRIMARY KEY, name TEXT,
  kind TEXT,                        -- 'expense' | 'income' | 'transfer'
  icon TEXT, color TEXT, is_default INTEGER
);

transactions (
  id                  INTEGER PRIMARY KEY,
  raw_message_id      INTEGER REFERENCES raw_messages(id),  -- NULL for manual entries
  account_id          INTEGER REFERENCES accounts(id),
  category_id         INTEGER REFERENCES categories(id),
  direction           TEXT NOT NULL,     -- 'debit' | 'credit'
  amount_minor        INTEGER NOT NULL,  -- cents/paise as integer. Never floats for money
  currency            TEXT NOT NULL,     -- ISO 4217
  merchant            TEXT,
  occurred_at         INTEGER NOT NULL,
  balance_after_minor INTEGER,
  bank_ref            TEXT,              -- UPI ref / txn id, used for dedupe
  status              TEXT NOT NULL,     -- 'confirmed' | 'needs_review' | 'ignored'
  confidence          REAL,
  note                TEXT,
  UNIQUE(account_id, bank_ref)
);

category_rules (                         -- learned from user corrections
  id INTEGER PRIMARY KEY,
  match_type TEXT,                       -- 'merchant_exact' | 'merchant_contains' | 'sender'
  pattern TEXT, category_id INTEGER, created_at INTEGER
);

schema_version (v INTEGER);              -- simple forward-only migrations
```

Key decisions:
- **Keep raw messages** until the user deletes them. When the parser improves, re-run it over history.
- **Integer minor units** for money. Floats cause rounding errors.
- **Dedupe on two levels:** `raw_messages.hash` stops the same SMS being ingested twice (live receiver plus inbox import). `transactions(account_id, bank_ref)` stops one transaction being logged twice when the bank sends two SMS for it.

---

## 3. The parser (the real product)

Pure TypeScript, no I/O: `parse(message) → ParseResult`. Fully unit-testable.

```ts
type ParseResult =
  | { kind: 'transaction'; direction: 'debit' | 'credit'; amountMinor: number; currency: string;
      merchant?: string; last4?: string; balanceMinor?: number; ref?: string;
      occurredAt?: number; confidence: number; templateId?: string }
  | { kind: 'ignore'; reason: 'otp' | 'promo' | 'balance_only' | 'declined' | 'not_financial' }
  | { kind: 'unknown' };
```

### Pipeline
1. **Pre-filter (ignore):** OTP/verification codes ("OTP", "do not share", "verification code"), promos ("offer", "cashback up to", "pre-approved", "loan"), declined/failed transactions, balance-only alerts.
2. **Bank-specific templates:** a registry keyed by sender ID pattern (`/HDFCBK$/`, `/SBIINB$/` …), each with 1–N regexes using named groups. Highest confidence (0.95).
3. **Generic extractor** when no template matches:
   - Amount: `(?:Rs\.?|INR|₹|USD|\$|KES|NGN|AED|…)\s?([\d,]+(?:\.\d{1,2})?)`. Handle Indian grouping (`1,23,456.00`) and currency after the number.
   - Direction: debit words (`debited|spent|paid|withdrawn|sent|purchase|dr\b`), credit words (`credited|received|deposited|refund|cr\b`). If both appear, the one nearest the amount wins.
   - Last-4: `(?:a\/c|acct|account|card)\s*(?:no\.?)?\s*[xX*]+(\d{3,4})`
   - Merchant: text after `at|to|from|VPA|by`, up to a delimiter (`on|ref|\.|Avl`)
   - Balance: `(?:avl|available)\.?\s*bal(?:ance)?[:\s]*<amount>`
   - Ref: `(?:ref|txn|utr|upi)\s*(?:no|id)?[:.\s]*([A-Z0-9]{6,})`
   - Date: taken from the body if present, otherwise `received_at`.
   - Confidence: 0.5 base, plus points for each field found. Below 0.7 goes to `needs_review`.
4. **Categorize:** user `category_rules` first, then a built-in merchant keyword map (`swiggy|zomato|uber eats → Food`, `uber|ola|lyft → Transport` …), otherwise "Uncategorized".
5. **Transfers:** a debit from account A and a credit to account B for the same amount within 10 minutes become one transfer, so they don't count as both expense and income.

### Fixture corpus (do this first)
- `parser/fixtures/*.json`: `{ sender, body, expected }`. Collect **at least 200 real messages** from the banks you care about before writing templates. Anonymize account numbers and names.
- CI fails if accuracy on the corpus drops.
- Track 3 numbers: % parsed, amount accuracy, direction accuracy. **Direction must be 100%**: a debit logged as a credit is worse than a missed transaction.

---

## 4. Android intake

Expo module `modules/sms-intake` (Kotlin).

1. **Permissions:** `RECEIVE_SMS`, `READ_SMS` added via a config plugin. Request them at runtime during onboarding, after a screen that explains why.
2. **Real-time:** a manifest-registered `BroadcastReceiver` for `android.provider.Telephony.SMS_RECEIVED`.
   - Join multipart PDUs (`Telephony.Sms.Intents.getMessagesFromIntent`) into one body. Long bank SMS arrive in parts.
   - Cheap filter in Kotlin: drop the message if the body has no digit, or the sender is a plain 10+ digit personal number. Keeps personal texts out of the DB.
   - Write to the **same SQLite file** the app uses (path stored once in SharedPreferences), `INSERT OR IGNORE` into `raw_messages`. Must work while the app is killed.
3. **History import:** `ContentResolver.query(Telephony.Sms.Inbox.CONTENT_URI)`, filtered by date (default last 90 days), paged 500 at a time, with progress events to JS.
4. **Fallback mode (if Play rejects the SMS permission):** a `NotificationListenerService` that reads notifications from the default SMS app. The user grants it in system settings; it writes to the same queue. Build it behind a flag from the start, so a Play rejection doesn't block launch.
5. **Gotchas:**
   - Android 13+: needs the notification permission for any local notifications.
   - Android 15+: some OTP messages are hidden from non-SMS apps. Fine, OTPs are ignored anyway.
   - Sideloaded APKs on Android 13+ get "Restricted settings" for SMS/notification access. Testers allow it via App info → ⋮ → Allow restricted settings.
   - Dual SIM: store `subscription_id` if you want per-SIM accounts later.
   - OEM battery killers (Xiaomi, Oppo, Vivo, Samsung): SMS receivers still fire, but test on at least one of these.

---

## 5. iOS intake

Since the app can't read SMS, the user creates a **Personal Automation** that hands each bank message to the app.

1. **App Intent** (Swift, iOS 17+) inside the app, via an Expo module + config plugin:
   ```swift
   struct LogMessageIntent: AppIntent {
     static var title: LocalizedStringResource = "Log Transaction Message"
     static var openAppWhenRun = false
     @Parameter(title: "Message") var body: String
     @Parameter(title: "Sender") var sender: String?
     func perform() async throws -> some IntentResult {
       try RawQueue.shared.append(body: body, sender: sender, receivedAt: .now) // shared SQLite
       return .result()
     }
   }
   ```
   Plus an `AppShortcutsProvider`, so the action appears in Shortcuts with no extra setup.
2. **App Group** (`group.com.yourco.smoneys`): put the SQLite DB in the shared container so the intent and the app use the same file. The config plugin adds the entitlement.
3. **User setup** (guided onboarding screen with a short video):
   Shortcuts → Automation → New → **Message** → *Sender* = your bank (or *Message Contains* "debited" / "credited") → **Run Immediately** → action "Log Transaction Message" with *Message* = Shortcut Input.
   - One automation per bank sender, or one per keyword. The guide covers both.
   - Ship a **prebuilt Shortcut iCloud link** to cut the steps. Automations themselves can't be shared by link, only the shortcut they run.
   - Finish onboarding with "send yourself a test message containing 'debited Rs 1'" and show a tick when it arrives.
4. **Backfill:** iOS can't read history. Offer an "Import text" screen: copy messages from Messages, paste, split into messages, parse each.
5. **Other inputs:** Share Extension (share a message's text to the app), manual entry, bank statement CSV import (later).
6. **Gotchas:**
   - "Run Immediately" for Message automations needs iOS 17+. Set that as the minimum.
   - The **simulator can't trigger Message automations.** iOS intake must be tested on a real iPhone; unit-test the Swift queue writer on its own.
   - App Review: explain in the review notes that SMS capture is set up by the user in Shortcuts, and attach a demo video.

---

## 6. Screens

| Screen | Contents |
|---|---|
| **Onboarding** | Value prop → privacy promise (on-device only) → per platform: Android permission + "import last 90 days?"; iOS Shortcut setup guide with a test-message check |
| **Home / Dashboard** | Month switcher; income, expense, net; spend-by-category donut; daily spend bars; "N to review" banner |
| **Transactions** | Grouped by day, search, filters (account, category, type, date), swipe to recategorize or ignore |
| **Review inbox** | `needs_review` items and unparsed messages, showing the raw SMS. Fix amount, direction or category in one tap. "Always put *Swiggy* in Food" creates a `category_rule` |
| **Transaction detail** | All fields, raw message, note, split across categories (later) |
| **Add manually** | Amount keypad, direction toggle, category, account, date |
| **Accounts** | Auto-created from last-4 + sender; rename, merge, latest known balance |
| **Categories & rules** | Edit categories; view and delete learned rules |
| **Settings** | App lock, default currency, intake status (Android: permission state; iOS: time of last message received), re-parse all, export CSV, delete all data |

---

## 7. Privacy and security (non-negotiable for a finance app)

- **No network calls with message content.** v1 has no backend. Say so in onboarding and the store listings.
- Filter personal SMS in the native receiver, before storage (section 4.2).
- App lock with biometrics; hide the app-switcher snapshot.
- SQLCipher-encrypted DB (`expo-sqlite` supports it), key kept in Keychain/Keystore via `expo-secure-store`. Do this before public launch.
- Show account numbers as last-4 only.
- "Delete all data" really deletes: the DB file, the App Group container, preferences.
- Store forms: Play Data safety ("SMS processed on device, not shared"); App Store privacy label "Data Not Collected" if nothing leaves the device.

---

## 8. Build phases

### Phase 0 — Groundwork (2–3 days)
- [ ] Decide target country, banks and currency (see Open questions). This decides the parser.
- [ ] Collect at least 200 real transaction SMS from those banks into `parser/fixtures`, anonymized.
- [ ] Create the Expo TypeScript app, add `expo-dev-client`, set up EAS and git.
- [ ] Apple Developer account (App Groups need one) and Play Console account.

### Phase 1 — Parser + data core (1 week), no native code yet
- [ ] Parser pipeline (section 3): template registry, generic extractor, categorizer.
- [ ] Jest over the fixture corpus. Target: at least 95% parsed, 100% direction correct.
- [ ] SQLite schema, migrations, repository functions (`ingestRaw`, `processPending`, `listTransactions`, `monthlySummary`).
- [ ] `processPending()`: reads pending raw messages, parses, dedupes, writes transactions. Safe to run twice.
- **Done when:** tests pass on the corpus, and a script ingests the fixtures into SQLite and prints a correct monthly summary.

### Phase 2 — UI with manual and paste input (1–1.5 weeks)
- [ ] Dashboard, Transactions, Detail, Add manually, Review inbox, Categories.
- [ ] "Paste messages" import (works on both platforms; it's also the iOS backfill).
- [ ] Category rules learned from corrections.
- **Done when:** on both simulators, pasting 20 bank SMS gives correct totals and charts.

### Phase 3 — Native intake (1.5–2 weeks)
- [ ] Android module: receiver, inbox import with progress, permission onboarding. Test with `adb emu sms send <sender> "<body>"` on the emulator, then on a real phone with real bank SMS.
- [ ] Android notification-listener fallback, behind a flag.
- [ ] iOS: App Group config plugin, App Intent + AppShortcutsProvider, shared DB location, setup guide, prebuilt Shortcut link.
- [ ] Run `processPending()` on app start and whenever the app comes to the foreground.
- **Done when:** a real bank SMS on a real Android phone (app killed) and on a real iPhone (automation set up) both show up correctly the next time the app opens.

### Phase 4 — Polish (1 week)
- [ ] App lock, app-switcher privacy, encrypted DB.
- [ ] CSV export, re-parse all, delete all data.
- [ ] Transfer detection; refunds and reversals linked to the original transaction.
- [ ] Android: background parse + "₹450 at Swiggy, tap to categorize" notification.
- [ ] Empty and error states; accessibility pass (labels, dynamic type, contrast).
- [ ] Maestro E2E: onboarding → paste → review → dashboard, on both platforms.

### Phase 5 — Beta and store release (1–2 weeks, mostly waiting on review)
- [ ] TestFlight + Play internal testing with 5–10 people on different banks. Add an opt-in "send this unparsed message" button (user sees and edits the text first) to grow the fixture corpus.
- [ ] **Play SMS Permissions Declaration:** choose "SMS-based money management", record a demo video showing the core feature needs SMS, link the privacy policy. Expect one rejection round; the notification-listener mode is plan B.
- [ ] App Store review notes + Shortcut setup demo video.
- [ ] Privacy policy page, store screenshots.

**Total: about 6–8 weeks for one developer.**

---

## 9. Testing

| What | How |
|---|---|
| Parser | Jest over the fixture corpus; every bug report becomes a new fixture |
| DB / repository | Jest against the same SQL (e.g. `better-sqlite3` in Node) |
| Android intake | Emulator `adb emu sms send`; real device for multipart SMS and OEM battery behavior |
| iOS intake | Real device only; unit-test the Swift queue writer |
| E2E | Maestro flows on both platforms |
| CI | Typecheck, lint and Jest on every push (GitHub Actions or EAS Workflows) |

---

## 10. Later (deliberately out of v1)

- Category budgets with alerts.
- Recurring/subscription detection (same merchant, similar amount, monthly).
- Encrypted cloud backup with a user-held key, then multi-device sync.
- AI fallback for unparsed messages, **on-device only** (Apple Foundation Models on iOS 26+, Gemini Nano on supported Android) so the privacy promise holds.
- Bank statement PDF/CSV import.
- Home-screen widgets (month spend).
- Bank-data APIs (Plaid; Account Aggregator in India; Mono in Africa) as an alternative to SMS.

---

## 11. Open questions (answer before Phase 0 ends)

1. **Which country and which banks/wallets?** SMS formats differ completely by region (India UPI, Kenya M-Pesa, Nigeria, UAE, US). The parser templates depend on this.
2. **One currency or several?** The schema supports several; the UI is simpler with one.
3. **Personal use or store release?** For personal use you can sideload on Android and skip the Play SMS review entirely.
4. **Is iOS 17 as the minimum OK?** It's needed for Message automations that run without a tap.

---

## 12. Repo layout

```
smoneys/
  app/                  # expo-router screens
  src/
    parser/             # pure TS: filters.ts, templates/, generic.ts, categorize.ts
    db/                 # schema.ts, migrations.ts, repo.ts
    intake/             # processPending.ts, paste import, JS side of native modules
    ui/                 # shared components, charts
  modules/
    sms-intake/         # Expo module: Kotlin receiver, inbox reader, notification listener
    ios-intents/        # Expo module + config plugin: App Intent, App Group
  parser/fixtures/      # anonymized real SMS + expected results
  e2e/                  # Maestro flows
  app.config.ts
  eas.json
```
