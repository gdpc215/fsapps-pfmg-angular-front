# Work plan

Build in this order. Each milestone ends with build and tests passing.

## M0. Baseline (small)
- Commit the pending work, leaving out the `docs/Movimientos` shortcut.
- Branch for the rebuild.

## M1. Domain core (medium)
- `domain/`: money, dates, parser, matcher, categorize, transfers, cycles, totals, recurring.
- Tests with **made-up** rows. No real bank data in the repository.
- A local script that runs every snapshot folder through parser and matcher and prints counts per file: same, new, changed, unsure, vanished. The folder path is a parameter; the output is not committed.

**Done when:** the script runs all folders, and a hand check of three consecutive card snapshots agrees with it.

This is the milestone that tells you whether the design works. Tune the matcher here, before any screen exists.

## M2. Data layer (medium)
- Dexie schema and repositories.
- Import as one transaction, undo, file-hash check, date-order check.
- Backup export and restore.

**Done when:** tests show that import then undo leaves the database as before, and that importing a file twice changes nothing.

## M3. Shell and settings (medium)
- New app shell and navigation; delete the old features, services and Gmail sync.
- Accounts, categories, rules, aliases, backup screens; seed data.

## M4. Import (large)
- File and folder picker, ordered queue with progress, skip and stop.
- Review screen showing only exceptions, with the new rows collapsed.
- USD rate once per folder; statement date from the folder name; balance optional.

**Done when:** J1 and J2 in [02-mvp-scope.md](02-mvp-scope.md) work on a copy of three folders.

## M5. Ledger (medium)
- Search and filters (account, category, text, dates, amount, status), paging.
- Edit category, note, status; add manual entry; create a rule from an entry; apply rules to uncategorized.

## M6. Answers (medium)
- Card cycle: follow-up, close, history.
- Month view with category breakdown.
- Recurring definitions and status.
- Home: balances, balance check, due items, pending reviews.

## M7. Acceptance (small, plus your time)
- Follow [05-backfill-and-acceptance.md](05-backfill-and-acceptance.md).
- Replace `README.md` and `docs/PROJECT_OVERVIEW.md` with descriptions of what was built.

## Order

```
M0 → M1 → M2 → M3 → M4 → M5 → M6 → M7
```

M5 and M6 can run in parallel.

## Risks

| Risk | Response |
|---|---|
| The matcher asks too often, or merges the wrong rows | M1 script on real files before building screens |
| Browser data gets cleared | Backup after each import session; request persistent storage |
| Opening the app on another port or browser shows an empty database | Always use `npm start` (port 2105) in the same browser |
| Rebuild stalls with no working app | The current app stays on its branch until M7 passes |
