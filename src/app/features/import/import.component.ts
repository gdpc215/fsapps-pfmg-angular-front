import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { LedgerStore } from '../../data/ledger.store';
import { owedFor, usesAvailableLine } from '../../domain/accounts';
import { cycleContaining, cyclesBetween } from '../../domain/cycles';
import { CycleEstimate, cycleEstimates, describeEstimate, estimateEndingAt } from '../../domain/interest';
import { daysBetween } from '../../domain/dates';
import { Action, PreviewItem } from '../../domain/import-plan';
import { toCents } from '../../domain/money';
import { Statement } from '../../domain/types';
import { CategorySelectComponent } from '../../shared/category-select.component';
import { MoneyPipe } from '../../shared/money.pipe';
import { UiService } from '../../shared/ui.service';
import { ImportSession } from './import-session';

@Component({
  selector: 'app-import',
  imports: [FormsModule, MatButtonModule, CategorySelectComponent, MoneyPipe],
  templateUrl: './import.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportComponent {
  protected readonly session = inject(ImportSession);
  protected readonly store = inject(LedgerStore);
  private readonly ui = inject(UiService);

  protected readonly account = computed(() =>
    this.store.accountsById().get(this.session.current()?.accountId ?? ''));

  protected readonly balanceLabel = computed(() => {
    const account = this.account();
    if (account?.kind !== 'card') return 'Balance';
    return usesAvailableLine(account) ? 'Available line' : 'Amount you owe';
  });

  /** The debt worked out from a typed available line. */
  protected readonly owed = computed(() => {
    const account = this.account();
    const typed = this.session.balance();
    return account && usesAvailableLine(account) && typed !== null ? owedFor(account, toCents(typed)) : null;
  });

  /** The cycle the statement date falls in, for a card. */
  protected readonly cycleNote = computed(() => {
    const account = this.account();
    const date = this.session.current()?.statementDate;
    if (account?.kind !== 'card' || !date) return '';
    const cycle = cycleContaining(account.closingDay ?? 15, date);
    const days = daysBetween(date, cycle.end);
    return `Cycle ${cycle.start} to ${cycle.end}, ${days ? `closes in ${days} day${days === 1 ? '' : 's'}` : 'closes this day'}.`;
  });

  /** Said when the file's dates run past a closing day, so cycles close. */
  protected readonly crossing = computed(() => {
    const account = this.account();
    const preview = this.session.preview();
    const date = this.session.current()?.statementDate;
    if (account?.kind !== 'card' || !preview || !date) return '';
    const dates = preview.file.rows.map(r => r.date).sort();
    const newest = [dates[dates.length - 1], date].sort().pop()!;
    const cycles = cyclesBetween(account.closingDay ?? 15, dates[0] ?? date, newest);
    if (cycles.length < 2) return '';
    const closing = cycles.slice(0, -1).map(c => c.end).join(', ');
    return `This file covers ${cycles.length} cycles. Closing: ${closing}. The cycle ending ${cycles[cycles.length - 1].end} stays open.`;
  });

  protected readonly groups = computed(() => {
    const items = this.session.preview()?.items ?? [];
    const of = (...kinds: string[]) => items.filter(i => kinds.includes(i.result.kind));
    return {
      decide: of('changed', 'unsure'),
      added: of('new'),
      same: of('same').length,
      skipped: of('skipped').length,
    };
  });

  protected readonly counts = computed(() => {
    const tally: Partial<Record<string, number>> = {};
    for (const item of this.session.queue()) tally[item.status] = (tally[item.status] ?? 0) + 1;
    return tally;
  });

  protected readonly problems = computed(() =>
    this.session.queue().filter(i => i.status === 'refused' || i.status === 'failed' || i.status === 'skipped'));

  /** Newest imports first; only the latest of each account can be undone. */
  protected readonly recent = computed(() => {
    const seen = new Set<string>();
    const estimates = new Map<string, CycleEstimate[]>();
    for (const card of this.store.cards()) {
      estimates.set(card.id, cycleEstimates(card, this.store.statements(), this.store.entries()));
    }
    return [...this.store.statements()]
      .sort((a, b) => b.importedAt.localeCompare(a.importedAt))
      .map(statement => {
        const latest = !seen.has(statement.accountId);
        seen.add(statement.accountId);
        const declared = statement.balance !== undefined && estimates.has(statement.accountId);
        const note = declared ? describeEstimate(estimateEndingAt(statement.id, estimates.get(statement.accountId)!)) : '';
        return { statement, latest, note };
      })
      .slice(0, 12);
  });

  protected pickFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.session.start(Array.from(input.files ?? []));
    if (!this.session.queue().length) this.ui.error('No .xlsx statement files found.');
    input.value = '';
  }

  protected decide(item: PreviewItem, action: string): void {
    item.action = (action || undefined) as Action | undefined;
    this.session.touch();
  }

  protected setCategory(item: PreviewItem, categoryId: string | null): void {
    item.categoryId = categoryId;
    item.categoryTouched = true;
  }

  protected setRemove(index: number, remove: boolean): void {
    this.session.preview()!.vanished[index].remove = remove;
    this.session.touch();
  }

  protected async confirm(): Promise<void> {
    try {
      await this.session.confirm();
    } catch (error) {
      this.ui.error(error);
    }
  }

  protected async undo(statement: Statement): Promise<void> {
    const ok = await this.ui.confirm({
      title: 'Undo import?',
      message: `Removes what "${statement.fileName}" (${statement.statementDate}) added and restores what it changed.`,
      confirmLabel: 'Undo import',
    });
    if (!ok) return;
    try {
      await this.store.write(repository => repository.undoImport(statement.id));
      this.session.clear();
      this.ui.success('Import undone.');
    } catch (error) {
      this.ui.error(error);
    }
  }
}
