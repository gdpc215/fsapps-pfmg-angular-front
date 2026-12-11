/**
 * Runs every snapshot folder through the parser, matcher and import planner, in order, and prints
 * counts per file. Nothing is saved.
 *
 *   npm run analyze -- "<folder with YYYYMMDD subfolders>"
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { accountForFile, folderDate } from '../src/app/domain/files';
import { addOneYear, buildPreview, LedgerState, planImport } from '../src/app/domain/import-plan';
import { parseWorkbook } from '../src/app/domain/parse';
import { seedData } from '../src/app/domain/seed';

const root = process.argv[2];
if (!root) {
  console.error('Usage: npm run analyze -- "<folder with YYYYMMDD subfolders>"');
  process.exit(1);
}

const seed = seedData();
const state: LedgerState = {
  entries: [], lines: [], statements: [], recurrings: [], matches: [],
  categories: seed.categories, rules: seed.rules, aliases: seed.aliases,
};
const sum = { files: 0, same: 0, new: 0, changed: 0, unsure: 0, vanished: 0, notImported: 0 };

console.log('folder    account                 rows same  new  chg  uns  van  notes');
for (const folder of readdirSync(root).sort()) {
  const date = folderDate(`${folder}/x`);
  if (!date) continue;
  for (const fileName of readdirSync(join(root, folder)).filter(f => f.toLowerCase().endsWith('.xlsx')).sort()) {
    const account = accountForFile(fileName, seed.accounts);
    const label = `${folder}  ${(account?.name ?? fileName).padEnd(23)}`;
    if (!account) {
      console.log(`${label} no account matches the file name`);
      sum.notImported++;
      continue;
    }
    try {
      const data = readFileSync(join(root, folder, fileName));
      const parsed = parseWorkbook(data);
      const file = {
        fileName, statementDate: date, rows: parsed.rows, sheetCount: parsed.sheetCount,
        fileHash: createHash('sha256').update(data).digest('hex'),
      };
      let preview = buildPreview(account, file, state);
      if (preview.yearBehind) {
        console.log(`${label} year is one behind, corrected for this run`);
        preview = buildPreview(account, addOneYear(file), state);
      }

      const count = (kind: string) => preview.items.filter(i => i.result.kind === kind).length;
      const c = {
        same: count('same'), new: count('new'), changed: count('changed'), unsure: count('unsure'),
        vanished: preview.vanished.length,
      };
      console.log(`${label} ${String(parsed.rows.length).padStart(4)}${[c.same, c.new, c.changed, c.unsure, c.vanished]
        .map(n => String(n).padStart(5)).join('')}  ${preview.warnings.join(' ')}`);
      if (preview.suspicious) {
        sum.notImported++;
        continue;
      }

      // Simulated decisions: accept "probably changed", treat "unsure" as new, keep vanished.
      for (const item of preview.items) item.action ??= item.result.kind === 'changed' ? 'update' : 'add';
      const changes = planImport(preview, state, { usdRate: 3.75, todayDate: date });
      const byId = new Map(state.entries.map(e => [e.id, e]));
      for (const e of changes.entries) byId.set(e.id, e);
      state.entries = [...byId.values()];
      state.lines.push(...changes.lines);
      state.statements.push(changes.statement);

      sum.files++;
      for (const k of ['same', 'new', 'changed', 'unsure', 'vanished'] as const) sum[k] += c[k];
    } catch (error) {
      console.log(`${label} NOT IMPORTED: ${(error as Error).message}`);
      sum.notImported++;
    }
  }
}
console.log('\n', sum);
console.log('entries:', state.entries.length,
  '| categorized:', state.entries.filter(e => e.categoryId).length,
  '| transfer pairs:', new Set(state.entries.map(e => e.transferGroupId).filter(Boolean)).size);
