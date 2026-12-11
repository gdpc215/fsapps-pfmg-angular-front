import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { LedgerStore } from '../data/ledger.store';
import { daysBetween, today } from '../domain/dates';
import { newId } from '../domain/ids';
import { toCents } from '../domain/money';
import { periodOf, previousPeriod, recurringStatus, targetDate } from '../domain/recurring';
import { Entry, Recurring, RecurringMatch } from '../domain/types';
import { MoneyPipe } from '../shared/money.pipe';
import { UiService } from '../shared/ui.service';

const STATUS_LABEL = { done: 'Done', pending: 'Pending', notYetDue: 'Not yet due', notConfigured: 'No date set' };
const ORDER = { pending: 0, notConfigured: 1, notYetDue: 2, done: 3 };

/** Form values use soles, not cents. */
type Draft = Omit<Recurring, 'amount' | 'amountRange'> & { amount?: number | null; amountRange?: number | null };

@Component({
  selector: 'app-recurring',
  imports: [FormsModule, MatButtonModule, MoneyPipe],
  templateUrl: './recurring.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecurringComponent {
  protected readonly store = inject(LedgerStore);
  private readonly ui = inject(UiService);
  protected readonly labels = STATUS_LABEL;
  protected draft: Draft | null = null;
  protected linking = '';

  protected readonly rows = computed(() => {
    const { recurrings, matches } = this.store.state();
    const now = today();
    return recurrings
      .map(recurring => {
        const period = periodOf(recurring, now);
        const before = previousPeriod(recurring, period);
        const match = matches.find(m => m.recurringId === recurring.id && m.period === period);
        return {
          recurring,
          period,
          match,
          entry: match?.entryId ? this.store.entries().find(e => e.id === match.entryId) : undefined,
          status: recurringStatus(recurring, period, matches, now),
          due: targetDate(recurring, period),
          before,
          beforeStatus: recurringStatus(recurring, before, matches, now),
        };
      })
      .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.recurring.name.localeCompare(b.recurring.name));
  });

  /** Entries of the account that could be this period's payment, closest to the due date first. */
  protected candidates(recurring: Recurring, period: string): Entry[] {
    const used = new Set(this.store.state().matches.map(m => m.entryId));
    const due = targetDate(recurring, period) ?? today();
    return this.store.entries()
      .filter(e => e.accountId === recurring.accountId && e.status !== 'void' && !used.has(e.id) &&
        daysBetween(e.date, due) <= (recurring.frequency === 'monthly' ? 31 : 90))
      .sort((a, b) => daysBetween(a.date, due) - daysBetween(b.date, due))
      .slice(0, 40);
  }

  protected async markDone(recurring: Recurring, period: string, entryId?: string): Promise<void> {
    const match: RecurringMatch = {
      id: newId(), recurringId: recurring.id, period, doneOn: today(), mode: 'manual', ...(entryId ? { entryId } : {}),
    };
    this.linking = '';
    await this.store.write(r => r.put('matches', match));
  }

  protected unlink(match: RecurringMatch): void {
    void this.store.write(r => r.remove('matches', match.id));
  }

  protected add(): void {
    this.draft = {
      id: newId(), name: '', note: '', accountId: this.store.accounts()[0]?.id ?? '',
      frequency: 'monthly', mode: 'auto', dayRange: 5,
    };
  }

  protected edit(recurring: Recurring): void {
    this.draft = {
      ...recurring,
      amount: recurring.amount === undefined ? null : recurring.amount / 100,
      amountRange: recurring.amountRange === undefined ? null : recurring.amountRange / 100,
    };
  }

  protected async save(): Promise<void> {
    const d = this.draft;
    if (!d?.name.trim() || !d.accountId) {
      this.ui.error('Name and account are required.');
      return;
    }
    if (d.mode === 'auto' && !d.text?.trim() && !d.amount) {
      this.ui.error('Automatic matching needs a description text or an amount.');
      return;
    }
    const record: Recurring = {
      id: d.id, name: d.name.trim(), note: d.note, accountId: d.accountId, frequency: d.frequency, mode: d.mode,
      ...(d.currency ? { currency: d.currency } : {}),
      ...(d.amount ? { amount: toCents(d.amount), amountRange: toCents(d.amountRange ?? 0) } : {}),
      ...(d.text?.trim() ? { text: d.text.trim() } : {}),
      ...(d.day ? { day: d.day, dayRange: d.dayRange ?? 0 } : {}),
      ...(d.frequency === 'yearly' && d.month ? { month: d.month } : {}),
    };
    try {
      await this.store.write(async r => {
        await r.put('recurrings', record);
        await r.matchRecurrings();
      });
      this.draft = null;
    } catch (error) {
      this.ui.error(error);
    }
  }

  protected async remove(recurring: Recurring): Promise<void> {
    const ok = await this.ui.confirm({
      title: 'Delete recurring payment?', message: `${recurring.name} and its history.`, confirmLabel: 'Delete',
    });
    if (ok) await this.store.write(r => r.deleteRecurring(recurring.id));
  }
}
