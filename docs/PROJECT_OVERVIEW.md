# PFMG project overview

**Updated:** 2026-12-08, after the MVP rebuild. Scope and acceptance checks are in the [current plan](plans/final_plan/README.md).

## What the app is

A single-user ledger for BCP bank accounts and a VISA card. The bank only offers capped Excel exports that overlap and change over time (a pending movement later reappears with a different description or amount). The app keeps every exported line and matches it to one ledger entry.

It answers: what do I owe and have, where did the money go, which recurring payments are due, and how much interest did the card charge.

## Stack

Angular 19 (standalone components, signals, zoneless), Angular Material, Tailwind 3, IndexedDB through Dexie, SheetJS for Excel. No backend.

## Layout

```
src/app/
  domain/     plain TypeScript, no Angular: parsing, matching, import planning,
              categorization, transfers, cycles, totals, recurring, seed data
  data/       Dexie schema, repository, signal store, backup and restore
  features/   home, import, ledger, card cycle, month, recurring, settings
  shared/     money pipe, category picker, confirm dialog, messages
scripts/      dry-run analysis of a snapshot folder
```

Business rules belong in `domain/`, where they are unit tested. `data/` only reads and writes.

## Data model

| Record | Meaning |
|---|---|
| Account | `bank` or `card`, currency, file name patterns, order; a card also has closing and payment day and a credit line |
| Statement | One imported file: statement date, hash, optional balance and USD rate, undo journal |
| Line | A row exactly as the bank wrote it |
| Entry | What actually happened; collects one line from every snapshot that shows it |
| Category, Rule, Alias | Two-level categories, ordered match rules, names that mean one merchant |
| Recurring, RecurringMatch | An expected payment and the periods it was paid |

Money is stored as integer cents and dates as local `YYYY-MM-DD` strings. Negative amounts are money going out.

## Import

1. The file is parsed. One invalid date, amount, currency or description rejects the whole file.
2. A repeated file, or one older than the account's latest statement, is refused.
3. Lines are matched to entries in passes (see [design](plans/final_plan/03-design.md)).
4. You decide on "probably changed" and "unsure" lines and on vanished entries.
5. Everything is saved in one transaction. The latest import of an account can be undone.

In a batch, older files with nothing to decide are saved without asking. The newest snapshot is always shown.

## Card interest

The files list no interest. When you declare the available line on a card statement (debt = credit line − available line), the app finds the cycle the date falls in and, between two declared balances, estimates the interest of the cycle that closed in between as the debt change the movements do not explain. It is derived on every view and never stored. Cycles are implied by the dates in the files: a file that runs past a closing day closes that cycle and leaves the next one open. Card files stop on import so the line can be declared; cycles without declared lines before and after their closing show no interest.

## Not in the MVP

Gmail sync (removed in the rebuild; it stays in git history), charts, recurrence suggestions, a backend and cloud hosting.

## Known limits

- One browser holds the only copy. Back up regularly.
- Only the first sheet of a workbook is read.
- Balance checks can show a false difference when movements and the balance fall on the same day.
- The starting category rules cover a fraction of movements. The rest need rules or manual categories.
