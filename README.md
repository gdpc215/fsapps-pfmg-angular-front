# fsapps-pfmg-angular-front

A private, single-user ledger for BCP accounts and a VISA card. It turns overlapping bank Excel exports into one categorized history. Everything runs in the browser: there is no backend.

## Prerequisites

- Node.js 20+ and npm
- Chrome (for the tests)

## Getting started

```bash
npm install
npm start
```

Open `http://localhost:2105`.

## Using it

1. **Import** a single export, or a folder holding `YYYYMMDD` folders of exports. Files are loaded oldest first. You are only asked about movements that cannot be matched with certainty.
2. **Ledger**: search, categorize, add notes and manual entries, turn a categorization into a rule.
3. **Card cycle**: set the card's credit line in Settings, then declare the available line when importing a statement. Cycles follow from the dates in your files (a file that runs past a closing day closes that cycle and leaves the next open), and the page estimates the interest of each closed cycle from the declared balances. Card files always stop for the available line unless you untick the option. Use **Recalculate** (one cycle) or **Recalculate all** to correct or fill in the declared balances of files already imported.
4. **Month** and **Recurring**: spending by category, and which payments are still due.

Data lives in the browser's IndexedDB. **Export a backup** from Settings > Backup; clearing the site data erases the ledger.

## Scripts

- `npm start` - development server (port 2105)
- `npm run build` - production build
- `npm test -- --watch=false --browsers=ChromeHeadlessCI` - unit tests
- `npm run analyze -- "<folder of snapshots>"` - dry run of the import over real files, without storing anything. Reports what would be matched, changed, unsure or rejected.

## Documentation

- [Project overview](docs/PROJECT_OVERVIEW.md): how the app works
- [Current plan](docs/plans/final_plan/README.md): scope, design and acceptance checks

Older documents under [docs/plans/](docs/plans/) are history.

## Project ID

This project uses the identifier: **PFMG**
