# Design

## Data model

IndexedDB through [Dexie](https://dexie.org) (new dependency). Money is stored as **integer cents**. Dates are `YYYY-MM-DD` strings. Names are plain (`amount`, not `decAmount`).

| Table | Main fields |
|---|---|
| `accounts` | name, kind (`bank` or `card`), currency, fileNamePatterns, closingDay and paymentDay (card) |
| `statements` | accountId, statementDate, fileName, fileHash, balance (optional), usdRate, undo journal |
| `lines` | statementId, entryId, row number, date, description, currency, amount, operationNumber. **Never edited.** |
| `entries` | accountId, date, description, currency, amount, amountPen, categoryId, note, status (`posted`, `pending`, `void`), source (`statement`, `manual`, `interest`), transferGroupId |
| `categories` | name, parentId, kind (`expense`, `income`, `transfer`) |
| `rules` | match text, match type, priority, categoryId |
| `aliases` | descriptions that mean the same merchant |
| `cycleCloses` | accountId, closingDate, openingBalance, closingBalance, interestEntryId |
| `recurrings`, `recurringMatches` | as today |
| `settings` | single row |

A **line** is what the bank said in one file. An **entry** is what actually happened. One entry collects a line from every snapshot that shows it.

## Import

### 1. Parse
Reject the whole file if any row has an invalid date or amount. Read the first sheet and warn if there are more. A file whose hash was already imported is skipped.

### 2. Match
One pure function takes the account's entries and the file's lines and sorts them. Each entry matches at most one line, so identical same-day purchases stay separate.

Passes run over the whole file, in this order:

| Pass | Condition | Result |
|---|---|---|
| 1 | Same operation number, date and amount. Ignore constant numbers such as `00000001`. | Same |
| 2 | Same date, description, currency and amount | Same |
| 3 | USD, same description and amount, within 3 days | Same |
| 4 | Same currency, within 5 days, amount within 10%, similar description (first 8 normalized characters, or same alias group) | Probably changed |
| 5 | Same currency and amount, within 3 days, any description | Unsure |
| Rest | Unmatched line | New |
| Rest | Unmatched entry that an earlier statement showed, dated after this file's oldest date | Vanished |

The 10% and 8 are constants to tune during the backfill. The oldest date is excluded from "vanished" because the export cap may cut that day.

### 3. Review

| Result | Default | Choices |
|---|---|---|
| Same | Link the line, no question | none |
| New | Add | skip, mark pending |
| Probably changed | **Ask** | update the entry, or add as new |
| Unsure | **Ask** | same, update, or add as new |
| Vanished | Keep, shown | keep, or void |

**Update** keeps the entry and takes the new date, description and amount. Category, note and recurring link stay with it. `amountPen` is recalculated with this file's rate.

A skipped line is stored without an entry, so later snapshots do not offer it again.

### 4. Save
One database transaction: statement, lines, entry changes, categorization, transfer detection, recurring matching, undo journal.

Statements of an account must be imported in date order. An older file is refused, because it would overwrite newer values.

## Derived rules

**Categorize.** First matching rule by priority. Never overwrite a category set by hand.

**Transfers.** Two entries in different own accounts with the same non-constant operation number, same date and opposite signs get a shared `transferGroupId` and a transfer category. Card payments without a shared number are categorized by rules.

**Totals.** Entries with a transfer-kind category are left out of income and expense. `void` entries are left out of everything.

**Balance check.** Previous balance plus the entries dated between two statements, compared with the new balance. Show the difference; do not correct it. Same-day timing can cause false differences.

**Cycles.** The conciliation formula is that of [BUSINESS_LOGIC_v2](../local_v1/BUSINESS_LOGIC_v2.md) §4, with two windows:
- last finished cycle (for closing): ends on the most recent closing day on or before today;
- open cycle (for follow-up): from the day after that to the next closing day.

The previous close is the latest one dated before the cycle being closed. Redoing a close removes the old one and its interest entry first.

**Today** always comes from one local-time helper.

## Code structure

```
src/app/
  domain/     plain TypeScript, no Angular, fully unit tested
              money, dates, parse, match, categorize, transfers, cycles, totals, recurring
  data/       Dexie schema, repositories, import and undo, backup
  features/   home, import, ledger, card-cycle, month, recurring, settings
  shared/     category picker, amount display, confirm dialog
```

Standalone components with signals replace the NgModules.

### Carried over from today's code
| From | Keep |
|---|---|
| `excel-parser.service.ts` | Header normalization and date formats, with their tests |
| `duplication-logic.service.ts` | The test cases; the rules become matcher passes |
| `conciliation-calculator.service.ts` | The formula |
| `recurrent-matching.service.ts`, `category-matching.service.ts` | The logic |
| `default-data.service.ts` | Category and rule seeds, plus the real account names |
