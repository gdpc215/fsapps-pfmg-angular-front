# Backfill and acceptance

Run after M6.

## 1. Clean the source files
Work on a **copy** of the `Movimientos` folder.
- [ ] `20261123` VISA: repair the `Fecha` cells that hold a bare number.
- [ ] `20261123` Tarjeta Debito: it holds 2025 dates. Replace it with the right export, or leave it out.
- [ ] `20260818` VISA: confirm the first sheet is the one to load.
- [ ] Leave out `_prueba` and `_prueba2`.

## 2. Set up the app
- [ ] Check the accounts and their file name patterns: `Sueldo BCP`, `Tarjeta Debito`, `Ahorro Dólares`, `CTS Soles`, `VISA Infinite Sapphire`.
- [ ] Set currencies, and the card's closing and payment days.
- [ ] Review categories and rules; mark transfer and card payment categories as `transfer`.
- [ ] Collect a USD rate per folder.

## 3. Load
- [ ] Load the first three folders and check them by hand before continuing.
- [ ] Export a backup after every five folders.
- [ ] Load the rest. A fix to a cleaned file after later imports means undoing back to that point, so clean first.

## 4. Check the gaps
In these folders the oldest row is newer than anything in earlier ones. That can be a quiet period or missing movements; compare with online banking or the monthly statement, and add missing ones as manual entries.

| Account | Folders |
|---|---|
| VISA | `20260608`, `20260818`, `20261123` |
| Tarjeta Debito | `20251228`, `20260104`, `20260320`, `20260422`, `20260506`, `20260526`, `20260708`, `20260818`, `20260912`, `20261021`, `20261208` |

The longest Tarjeta Debito gap ends at `20261208` (about a month), likely tied to the `20261123` file above.

## 5. Acceptance
The MVP is done when all of these are true:

- [ ] Every folder is loaded; loading one again adds nothing.
- [ ] Repeated identical purchases on one day are all present.
- [ ] For one account and month, every statement movement is in the ledger exactly once.
- [ ] For one recent month, the expense total matches your own count from the statements.
- [ ] Balance checks on the last three snapshots show no unexplained difference.
- [ ] One card cycle closes with an interest figure you can explain.
- [ ] Recurring payments you know about show the right status.
- [ ] Uncategorized entries are under 10% of the last three months.
- [ ] A backup restored in a clean browser profile gives the same totals.
