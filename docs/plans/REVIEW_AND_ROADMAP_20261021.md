# PFMG review: direction check and changes

## Context
Local-only Angular 19 app (localStorage) to import BCP xlsx exports (4-6 accounts/cards per snapshot folder), dedupe overlapping days, categorize, report, remind recurrent purchases, and reconcile pending card movements to posted ones. Balances come from screenshots and are typed in by hand.

## Verdict
Direction is right and further along than the docs say (wizard, dedupe rules, categories/rules, cycle conciliation, recurrent matching, dashboards, Gmail sync all exist). Gaps are in the core promise: pending-to-posted reconciliation, charts, transfers, tests, and a few parser/dedupe bugs against your real files.

## Findings from the real files
- Bank exports (Sueldo, Tarjeta Debito, Ahorro Dólares, CTS): DD/MM/YYYY, header `Numero de Operacion`, capped at 20 rows. Card export: ISO dates, no operation number, capped at 80 rows, no pending flag.
- Parser bug: [excel-parser.service.ts:9-10](D:/Development/fsapps/fsapps-pfmg-angular-front/src/app/core/services/excel-parser.service.ts) only reads `N° Operacion`/`Operacion`, so `Numero de Operacion` is never read and dedupe rule D1 never fires for bank files. Fix: normalize headers (strip accents/case/punctuation) and accept `Numero de Operacion`.
- D1 risk once fixed: recurring ops numbers (`00000003` ITF, `00000001` interest, `00000002` maintenance) repeat across rows. Exclude op numbers that are all zeros-prefixed constants, or key on op+date+amount+description.
- Same op number appears in two accounts for own-account transfers (e.g. 01110772 in Sueldo -2751.20/-800 and Ahorro Dólares +800). Use it to link transfers (`transferGroupId` exists but has no UI/logic) and exclude them from spending reports.
- Card has legitimate identical same-day rows (`QUMA_PSIS 4` twice). [duplication-logic.service.ts](D:/Development/fsapps/fsapps-pfmg-angular-front/src/app/core/services/duplication-logic.service.ts) uses `find()` per row, so 2 incoming vs 1 stored marks both as duplicates and loses one. Fix: multiset matching, consuming each stored row at most once.
- Dedupe only compares ACTIVE rows (line 30-32), so a posted row never matches its PENDING predecessor. Pending card descriptions/amounts/dates often change when posted.
- 20-row cap on bank files means snapshots must overlap; add a coverage warning when the oldest row of an import is newer than the newest stored row for that account (possible gap).
- Balances: use the typed balance at import as a checkpoint per account; verify running sum between consecutive checkpoints (debit/CTS/USD too, not just card cycles) and surface the difference.

## Changes (priority order)
1. Parser: header normalization, accept new header, `.xlsx` multi-file/folder import per snapshot, per-file account auto-detect from filename (`Sueldo BCP`, `VISA Infinite Sapphire`, ...).
2. Dedupe: multiset matching; stricter D1; within-file safety.
3. Pending reconciliation (main feature): on import of card rows, auto-propose matches between PENDING rows missing from the new file / present with changed amount-date-description and new unmatched rows (same account, amount within tolerance, ±5 days, description similarity); user confirms in a conciliation screen; confirmed pair keeps the posted row as ACTIVE and soft-deletes or links the pending one. Pending rows older than N days absent from the file get flagged "never posted" for review. Detect that a pending row is pending by absence from later imports, since the export has no flag.
4. Transfers: auto-link by shared operation number across accounts and PAGO VISA vs card payment; exclude from expense totals.
5. Per-account balance checkpoints and discrepancy check.
6. Charts: add ng2-charts or ngx-echarts for category/month trends and top merchants; merchant normalization (strip city/`PE` padding, `DLC*`, `IZI*`, `YC-IO*` prefixes) feeding category rules and recurrent detection.
7. Recurrent: suggest recurrences automatically from history (same merchant, similar amount, periodic gap); reminders on dashboard (in-app only, since local).
8. Housekeeping: Karma tests (no spec files, no tsconfig.spec) starting with parser, dedupe, reconciliation; fix README/PROJECT_OVERVIEW (stale: port 2105, features exist); remove template leftovers (`logic/`, `environment.apiBase`, unused moment/date-fns); remove committed `dist/`; plan for localStorage 5 MB limit (move to IndexedDB) since 26 folders of history will exceed it; add export/backup of data.

## Verification
- Import 20260921 then 20261021 folders in order and confirm: overlapping rows deduped, `QUMA_PSIS 4` x2 kept, transfers linked, pending-to-posted proposals appear.
- Unit tests for parser (both header variants, both date formats), dedupe multiset, reconciliation matcher using rows from these files.
- Typed balances from the screenshots (e.g. 21/10: Sueldo 2,745.82; Débito 1,531.64; Ahorro $104.55) reconcile within 0.01 against imported movements.
