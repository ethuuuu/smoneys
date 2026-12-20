# smoneys

Expense and income tracker that reads bank and wallet SMS on the phone and turns them into transactions. Android first; everything stays on the device. Design and roadmap: [BUILD_PLAN.md](BUILD_PLAN.md).

## Run

Needs Node 24, JDK 17 and the Android SDK.

```bash
export JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home
npx expo run:android
```

Send a test bank SMS to a running emulator:

```bash
adb emu sms send 5551234 "Rs 300.00 debited from a/c XX1234 at UBER on 20-12-26 Ref 777766665555"
```

## Test

```bash
npm test        # parser + database tests (Node's built-in test runner and SQLite)
npm run typecheck
```

New bank format that is read wrong? Add the message (anonymized) to `tests/parse.test.ts` first, then fix `src/parser/parse.ts`.

## How it works

- `modules/sms-intake` (Kotlin): a receiver appends each incoming SMS that mentions money to `sms_queue.jsonl`; `readInbox` reads past SMS. No parsing in native code.
- `src/lib/sms.ts`: on launch, on resume and on each new SMS it drains the queue, re-reads the last 3 days of inbox (duplicates are dropped by the database), then parses.
- `src/parser/`: pure TypeScript parser and categorizer.
- `src/db/repo.ts`: all SQL (expo-sqlite). Money is stored as integer minor units.
- `src/app/`: screens (Home, Activity, Review, Settings, Add, Edit).
