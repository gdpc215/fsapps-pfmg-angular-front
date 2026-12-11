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
| `recurrings`, `matches` | expected payments and the periods they were paid |

A **line** is what the bank said in one file. An **entry** is what actually happened. One entry collects a line from every snapshot that shows it.

## Import

### 1. Parse
Reject the whole file if any row has an invalid date, amount, currency or description. Read the first sheet and warn if there are more. A file whose hash was already imported is skipped.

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

Passes 4 and 5 only consider entries dated from 5 days before the file's oldest row, because a movement can be posted with a later date than its pending version.

The 10% and 8 are constants to tune during the backfill. The oldest date is excluded from "vanished" because the export cap may cut that day.

### 3. Review

**Suspicious files** are never saved without asking and report nothing as vanished:
- *year behind*: adding one year to the newest row puts it within 14 days before the statement date. The review offers to add one year to every date.
- *old*: the newest row is more than 7 days older than the newest one already stored.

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

**Transfers.** Two entries in different own accounts with the same non-constant operation number, same date and opposite signs get a shared `transferGroupId` and a transfer category. Card payments and own transfers without a shared number are categorized by rules on the bank's fixed codes.

**Totals.** Entries with a transfer-kind category are left out of income and expense. `void` entries are left out of everything.

**Balance check.** Previous balance plus the entries dated between two statements, compared with the new balance. Show the difference; do not correct it. Same-day timing can cause false differences.

**Credit line.** A card may have a credit line. Its balances are then entered as the available line, and the debt is the line minus it (`owedFor`).

**Cycles.** A cycle ends on the card's closing day and starts the day after the previous one. A statement date belongs to the cycle that contains it; a date on the closing day belongs to the cycle ending that day. **Cycle list.** Cycles are implied by the files: one exists as soon as an entry or statement date falls in it, from the oldest date to the newest. A cycle is closed once a later date shows its closing day has passed; the cycle holding the newest date stays open. A file whose dates run past a closing day therefore closes that cycle and leaves the next one open. Nothing is stored, so the list is always consistent with the data.

**Interest estimate.** The card files list no interest, so it is inferred from the declared balances only. For two consecutive declared balances, the gap is the later balance minus (the earlier one plus the movements dated after it up to the later statement, pending included). A negative gap is debt the movements do not explain:
- exactly one closing date fell between the two statements: the gap is the interest of that cycle;
- several: one combined figure, not split;
- none: not interest, just a difference.
A gap in the owner's favor is never reported as interest. The estimate is derived on every view, never stored, so backfilling older files cannot leave it stale. Missing movements, fees, bank adjustments and a changed credit line all distort it, so it is shown as approximate.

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
| `conciliation-calculator.service.ts` | Nothing: replaced by the balance-gap estimate |
| `recurrent-matching.service.ts`, `category-matching.service.ts` | The logic |
| `default-data.service.ts` | Category and rule seeds, plus the real account names |
