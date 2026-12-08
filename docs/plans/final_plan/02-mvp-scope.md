# MVP scope

## Screens

| Screen | Purpose |
|---|---|
| Home | Balance per account with its date, recurring payments due, items waiting for review |
| Import | Drop files or a folder, review exceptions, undo the last import |
| Ledger | All entries: search, filter, edit. Replaces the transaction list and the explorer. |
| Card cycle | Open cycle so far, close a cycle, history |
| Month | Income, expense and category breakdown |
| Recurring | Definitions and current status in one place |
| Settings | Accounts, categories, rules, description aliases, backup |

## Journeys and acceptance criteria

### J1. Load the history (once)
Pick the `Movimientos` folder.
- Files run in date order; accounts are recognized from file names.
- Files with nothing to decide import without asking; the run stops at the others.
- A file with an invalid date or amount is rejected, naming the rows, and nothing from it is saved.
- Loading the same folder again adds nothing.

### J2. Routine import
- You see what is new, what changed, what disappeared, and what is unsure, before saving.
- Nothing is written until you confirm.
- The last import of an account can be undone.

### J3. Correct and categorize
- Change category, note and status from the import review and the ledger.
- Add a rule from an entry and apply it to all uncategorized ones.

### J4. Follow and close a card cycle
- At any time, see how far the entries are from the last entered balance.
- Close the most recent finished cycle; the first close asks for the opening balance.
- Redoing a close replaces it.

### J5. Check where things stand
- Month totals leave out own transfers and card payments.
- When a balance was entered, the app shows whether the movements since the previous one add up to it.
- "When did I last pay for X" takes one search.

### J6. Keep the data safe
- Export and restore a JSON backup; a restore in a clean browser gives the same totals.

## Original requests and where they land

From `prompts/initial.md` and `prompt2.md`:

| Request | In the MVP |
|---|---|
| Skip duplicates automatically; ask about doubtful ones | Yes, through the matcher |
| Duplication collections | Yes, renamed description aliases |
| USD rate asked at import | Yes |
| Replace a pending movement with its posted version | Yes, suggested for you to confirm |
| Mark a movement as pending | Yes |
| Categories, subcategories, match rules | Yes |
| Notes on movements | Yes |
| Interest by cycle conciliation, mid-cycle follow-up | Yes |
| Debit accounts, transfers, card payments | Yes |
| Recurring transactions, manual and automatic | Yes |
