import { computed, inject, Injectable, signal } from '@angular/core';
import { LedgerStore } from '../../data/ledger.store';
import { owedFor } from '../../domain/accounts';
import { today } from '../../domain/dates';
import { accountForFile, folderDate } from '../../domain/files';
import {
  addOneYear, buildPreview, ImportRefused, needsNoDecision, planImport, Preview, StatementFile,
} from '../../domain/import-plan';
import { sha256Hex } from '../../domain/hash';
import { toCents } from '../../domain/money';
import { parseWorkbook } from '../../domain/parse';

export type QueueStatus = 'waiting' | 'imported' | 'already' | 'refused' | 'failed' | 'skipped';

export interface QueueItem {
  file: File;
  name: string;
  statementDate: string;
  accountId: string | null;
  status: QueueStatus;
  message: string;
}

/** Why the run stopped on the current file. */
export type Stop = 'none' | 'account' | 'failed' | 'review';

const MAX_FILE_BYTES = 10 * 1024 * 1024;

/**
 * Works through the picked files in date order. Kept as a service so the queue survives moving to
 * another screen.
 */
@Injectable({ providedIn: 'root' })
export class ImportSession {
  private readonly store = inject(LedgerStore);

  readonly queue = signal<QueueItem[]>([]);
  readonly index = signal(0);
  readonly stop = signal<Stop>('none');
  readonly preview = signal<Preview | null>(null);
  readonly busy = signal(false);
  readonly autoImport = signal(true);

  /** USD rate per statement date, entered once for all files of a folder. */
  readonly rates = signal<Partial<Record<string, number>>>({});
  /** Balance as typed for the current file. */
  readonly balance = signal<number | null>(null);

  readonly current = computed(() => this.queue()[this.index()] ?? null);
  readonly finished = computed(() => this.queue().length > 0 && this.index() >= this.queue().length);

  readonly rate = computed(() => this.rates()[this.current()?.statementDate ?? '']);
  readonly needsRate = computed(() =>
    !!this.preview()?.items.some(i => i.result.line.currency === 'USD' && i.action !== 'skip' && i.action !== 'same'));

  /** A card statement cannot be saved without its balance: interest is worked out from the declared balances. */
  readonly needsBalance = computed(() => {
    const preview = this.preview();
    const account = preview && this.store.accountsById().get(preview.accountId);
    return account?.kind === 'card' && this.balance() === null;
  });
  readonly undecided = computed(() => this.preview()?.items.filter(i => !i.action).length ?? 0);

  start(files: File[]): void {
    const accounts = this.store.accounts();
    const items = files
      .filter(f => f.name.toLowerCase().endsWith('.xlsx') && !f.name.startsWith('~$'))
      // From a folder, only files inside a YYYYMMDD folder count.
      .filter(f => !f.webkitRelativePath || folderDate(f.webkitRelativePath))
      .map<QueueItem>(file => ({
        file,
        name: file.webkitRelativePath || file.name,
        statementDate: folderDate(file.webkitRelativePath) ?? today(),
        accountId: accountForFile(file.name, accounts)?.id ?? null,
        status: 'waiting',
        message: '',
      }))
      .sort((a, b) => a.statementDate.localeCompare(b.statementDate) || a.name.localeCompare(b.name));

    this.queue.set(items);
    this.index.set(0);
    this.stop.set('none');
    this.preview.set(null);
    if (items.length) void this.run();
  }

  clear(): void {
    this.queue.set([]);
    this.preview.set(null);
    this.stop.set('none');
  }

  setAccount(accountId: string): void {
    this.updateCurrent({ accountId });
    void this.run();
  }

  setStatementDate(statementDate: string): void {
    // Re-reading the file clears what was typed, so only do it when the date really changed.
    if (!statementDate || statementDate === this.current()?.statementDate) return;
    this.updateCurrent({ statementDate });
    void this.run();
  }

  setRate(value: number | null): void {
    const date = this.current()?.statementDate;
    if (date && value && value > 0) this.rates.update(r => ({ ...r, [date]: value }));
  }

  /** Re-emits the preview after the screen changed a decision inside it. */
  touch(): void {
    const preview = this.preview();
    if (preview) this.preview.set({ ...preview });
  }

  /** Accepts every "probably changed" suggestion as an update. */
  acceptSuggestions(): void {
    for (const item of this.preview()?.items ?? []) {
      if (item.result.kind === 'changed') item.action ??= 'update';
    }
    this.touch();
  }

  fixYear(): void {
    const item = this.current();
    const preview = this.preview();
    if (!item || !preview) return;
    this.open(item, addOneYear(preview.file));
  }

  skip(): void {
    this.updateCurrent({ status: 'skipped', message: 'Skipped by you.' });
    this.next();
    void this.run();
  }

  async confirm(): Promise<void> {
    if (this.busy() || !this.preview() || this.undecided() || this.needsBalance() || (this.needsRate() && !this.rate())) return;
    this.busy.set(true);
    try {
      await this.commit(this.preview()!);
      this.next();
    } finally {
      this.busy.set(false);
    }
    await this.run();
  }

  /** Advances until a file needs the user, or the queue ends. */
  async run(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.stop.set('none');
    this.preview.set(null);
    try {
      while (this.current()) {
        const item = this.current()!;
        if (!item.accountId) {
          this.stop.set('account');
          return;
        }
        try {
          const preview = this.open(item, await this.read(item));
          const newestDate = this.queue()[this.queue().length - 1].statementDate;
          // The newest snapshot is always shown, so balances can be entered.
          // A card file always waits for its balance.
          const isCard = this.store.accountsById().get(item.accountId)?.kind === 'card';
          const automatic = this.autoImport() && item.statementDate < newestDate && needsNoDecision(preview) &&
            (!this.needsRate() || !!this.rate()) && !isCard;
          if (!automatic) return;
          await this.commit(preview);
          this.next();
          this.stop.set('none');
          this.preview.set(null);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (error instanceof ImportRefused) {
            this.updateCurrent({ status: error.alreadyImported ? 'already' : 'refused', message });
            this.next();
          } else {
            this.updateCurrent({ status: 'failed', message });
            this.stop.set('failed');
            return;
          }
        }
        // Let the screen repaint between files of a long run.
        await new Promise(resolve => setTimeout(resolve));
      }
    } finally {
      this.busy.set(false);
    }
  }

  private async read(item: QueueItem): Promise<StatementFile> {
    if (item.file.size > MAX_FILE_BYTES) throw new Error('File is too large (max 10 MB).');
    const data = await item.file.arrayBuffer();
    const parsed = parseWorkbook(data);
    return {
      fileName: item.file.name,
      fileHash: await sha256Hex(data),
      statementDate: item.statementDate,
      rows: parsed.rows,
      sheetCount: parsed.sheetCount,
    };
  }

  private open(item: QueueItem, file: StatementFile): Preview {
    const account = this.store.accountsById().get(item.accountId!);
    if (!account) throw new Error('Unknown account.');
    const preview = buildPreview(account, { ...file, statementDate: item.statementDate }, this.store.state());
    this.balance.set(null);
    this.preview.set(preview);
    this.stop.set('review');
    return preview;
  }

  private async commit(preview: Preview): Promise<void> {
    const account = this.store.accountsById().get(preview.accountId)!;
    const typed = this.balance();
    // Card balances are typed as the available line when the card has a credit line, else as what you owe.
    const balance = typed === null ? undefined : account.kind === 'card' ? -owedFor(account, toCents(typed)) : toCents(typed);
    const changes = planImport(preview, this.store.state(), { balance, usdRate: this.rate() });
    await this.store.write(repository => repository.commitImport(changes));
    const added = changes.statement.undo.insertedEntryIds.length;
    const message = `${added} new, ${changes.statement.undo.previousEntries.length} updated`;
    this.updateCurrent({ status: 'imported', message });
  }

  private updateCurrent(patch: Partial<QueueItem>): void {
    this.queue.update(items => items.map((item, i) => (i === this.index() ? { ...item, ...patch } : item)));
  }

  private next(): void {
    this.index.update(i => i + 1);
    this.balance.set(null);
  }
}
