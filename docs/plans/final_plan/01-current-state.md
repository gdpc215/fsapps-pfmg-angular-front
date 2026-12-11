# Current state

Checked on 2026-12-08 on branch `feature/new-version`, including uncommitted changes. Line numbers refer to that state.

**Verification level:** code findings come from reading the source; none was reproduced in the running app. A TypeScript check (`tsc --noEmit -p tsconfig.app.json`) reported no errors. The production build and unit tests were **not** run.

## What exists

Accounts, 3-step import wizard, duplicate rules, categories and rules, card conciliation, recurrents with automatic matching, monthly and cycle dashboards, explorer, JSON backup and restore, Gmail sync, and unit tests for the parser and duplicate rules.

A large part of the 10-21 work is **not committed**.

The rebuild replaces most of this code. The findings stay here because they are the **requirements the new code must not repeat**.

## Gaps and defects

### Import

| # | Finding | Where | Answered by |
|---|---|---|---|
| 1 | An unrecognized date value is passed through and stored as the transaction date. The comment says it fails later; nothing checks it. | [excel-parser.service.ts:95](../../../src/app/core/services/excel-parser.service.ts#L95) | Parser rejects the file |
| 2 | USD rate defaults to 1.00, so USD rows can be converted 1:1 without notice. | [step-upload.component.ts:29](../../../src/app/features/import/pages/step-upload/step-upload.component.ts#L29) | No default rate |
| 3 | Rows marked for deletion are deleted on "Next", before the final save. Abandoning the wizard does not restore them. | [step-review.component.ts:73](../../../src/app/features/import/pages/step-review/step-review.component.ts#L73) | Preview, then one transaction |
| 4 | Duplicate rules run row by row, so a fuzzy match on an earlier row can consume the stored row that a later row matches exactly. | [duplication-logic.service.ts:70](../../../src/app/core/services/duplication-logic.service.ts#L70) | Whole-file matcher |
| 5 | The batch is dated with the day of import, not the statement day. Backfilled balances would be ordered by import time. | [step-finalize.component.ts:87](../../../src/app/features/import/pages/step-finalize/step-finalize.component.ts#L87) | Statement date |
| 6 | "Today" is taken from `toISOString()`, which is already tomorrow on Lima evenings. | step-finalize, conciliation-form, gmail-sync | One date helper |
| 7 | The list of existing rows in review excludes PENDING rows (the ones you most need to remove) and starts at the file's oldest date, not 5 days earlier. | [step-upload.component.ts:146](../../../src/app/features/import/pages/step-upload/step-upload.component.ts#L146) | "Vanished" entries |

### Editing and categorizing

| # | Finding | Where | Answered by |
|---|---|---|---|
| 8 | The transaction list is read-only. No screen changes a saved transaction's category, note or status. | [transactions.component.ts](../../../src/app/features/transactions/pages/transactions/transactions.component.ts) | Ledger screen |
| 9 | Import review neither shows nor lets you change the assigned category, though the original request asked for both. | [step-review.component.html](../../../src/app/features/import/pages/step-review/step-review.component.html) | Import review |

### Numbers

| # | Finding | Where | Answered by |
|---|---|---|---|
| 10 | The cycle always closes in the current calendar month. Before the closing day, conciliation closes a cycle that has not ended; after it, the cycle dashboard shows the finished cycle as the current one. | [conciliation-calculator.service.ts:65](../../../src/app/core/services/conciliation-calculator.service.ts#L65) | Two cycle windows |
| 11 | "Overwrite" adds a second cycle close and a second INTERES row, and can use the close being replaced as the previous one. | [conciliation-form.component.ts:98](../../../src/app/features/conciliation/pages/conciliation-form/conciliation-form.component.ts#L98) | One close per cycle |
| 12 | The first cycle assumes an opening balance of 0, so the whole prior debt is booked as interest. | [conciliation-form.component.ts:59](../../../src/app/features/conciliation/pages/conciliation-form/conciliation-form.component.ts#L59) | Opening balance field |
| 13 | Card payments and own-account transfers count as income and as expense. Nothing sets `transferGroupId`, so the "hide transfers" option has no effect. | [dashboard-calculator.service.ts:71](../../../src/app/core/services/dashboard-calculator.service.ts#L71) | Category kind and transfer detection |

## The real bank files

Source: the snapshot folders in OneDrive `Documents\Movimientos`. 28 dated folders (2025-11-30 to 2026-12-08) with up to five accounts each, about **2,000 distinct rows**. The count is approximate: a pending movement that later changed counts twice.

| Observation | Consequence |
|---|---|
| Bank accounts use `DD/MM/YYYY` and have an operation number; the card uses ISO dates and has none | Already handled |
| `20261123` VISA: some `Fecha` cells hold a bare number | Today they would be stored as dates. Fix the file. |
| `20260526` Sueldo BCP, `20260831` and `20261123` Tarjeta Debito carry dates with the year one behind | The import detects this and offers to add one year to the file. |
| Some Tarjeta Debito files mix text dates and Excel date cells | Handled by the parser; cover with a test |
| `20260818` VISA has two sheets with different row counts | Only the first sheet is read. Confirm it is the right one. |
| Files hold up to 34 rows (debit) and 111 (card) | Do not rely on fixed caps of 20 and 80 |
| The oldest row of some card and Tarjeta Debito files is newer than anything seen before | Possible missing movements. See [05-backfill-and-acceptance.md](05-backfill-and-acceptance.md). |
| About 2,000 rows, twice the 1,000 assumed in `DESIGN_LOCAL_v5` | The ledger screen needs paging, and storage should not be capped at 5 MB. |
