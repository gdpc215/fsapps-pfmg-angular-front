import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { LedgerStore } from '../data/ledger.store';
import { owedFor, usesAvailableLine } from '../domain/accounts';
import { Cycle, openCycle } from '../domain/cycles';
import { today } from '../domain/dates';
import { cycleLedger, statementsAround } from '../domain/interest';
import { toCents } from '../domain/money';
import { balanceCheck } from '../domain/totals';
import { Statement } from '../domain/types';
import { MoneyPipe } from '../shared/money.pipe';
import { UiService } from '../shared/ui.service';

@Component({
  selector: 'app-card-cycle',
  imports: [FormsModule, MatButtonModule, NgTemplateOutlet, RouterLink, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="page-title">Card cycle</h1>

    @if (!card()) {
      <p class="text-slate-500">No card account. Add one in Settings.</p>
    } @else {
      @if (store.cards().length > 1) {
        <select class="field mb-4" aria-label="Card" (change)="cardId.set($any($event.target).value); editing.set('')">
          @for (c of store.cards(); track c.id) { <option [value]="c.id" [selected]="c.id === card()!.id">{{ c.name }}</option> }
        </select>
      }

      @if (open(); as o) {
        <div class="panel">
          <h2 class="panel-title">Open cycle {{ o.cycle.start }} to {{ o.cycle.end }}</h2>
          <p class="text-sm">Spent {{ -o.spent | money }} · paid {{ o.paid | money }} · {{ o.count }} movements
            <a class="ml-2 text-blue-700 underline" routerLink="/ledger" [queryParams]="{ account: card()!.id }">see in ledger</a></p>
          @if (follow(); as f) {
            <p class="mt-2 text-sm">
              Between the balances of {{ f.from.statementDate }} and {{ f.to.statementDate }}:
              @if (f.difference === 0) { the movements add up. }
              @else { <strong>{{ f.difference | money }}</strong> not explained by the movements. }
            </p>
          }
        </div>
      }

      <div class="panel">
        <div class="flex items-center justify-between">
          <h2 class="panel-title">Cycles</h2>
          @if (rows().length) {
            <button mat-stroked-button [attr.aria-expanded]="editing() === all" (click)="toggleAll()">Recalculate all</button>
          }
        </div>
        <p class="mb-3 text-sm text-slate-500">
          A cycle exists as soon as a file has a date in it, and closes when a later date shows its closing day has
          passed; the cycle holding the newest date stays open. The interest of a closed cycle is the debt change the
          movements do not explain between the available lines you declared before and after its closing. Approximate:
          missing movements, fees and bank adjustments are counted as interest too.
        </p>
        @if (!card()!.creditLimit) {
          <div class="warning">Set the credit line in Settings, so the available line you declare can be turned into a debt.</div>
        }
        @if (editing() === all) {
          <div class="mb-3 rounded bg-slate-50 p-3"><ng-container [ngTemplateOutlet]="editor" /></div>
        }
        <table class="grid-table">
          <thead>
            <tr><th>Cycle</th><th>Status</th><th class="num">Movements</th><th class="num">Interest ≈</th><th></th><th></th></tr>
          </thead>
          <tbody>
            @for (r of rows(); track r.cycle.end) {
              <tr>
                <td>{{ r.cycle.start }} to {{ r.cycle.end }}</td>
                <td>{{ r.status === 'open' ? 'Open' : 'Closed' }}</td>
                <td class="num">{{ r.movements | money }}</td>
                <td class="num"><strong>{{ r.interest === null ? '—' : (r.interest | money) }}</strong></td>
                <td class="text-sm text-slate-500">{{ r.note }}</td>
                <td class="num">
                  <button mat-button [attr.aria-expanded]="editing() === r.cycle.end" (click)="toggle(r.cycle)">Recalculate</button>
                </td>
              </tr>
              @if (editing() === r.cycle.end) {
                <tr>
                  <td colspan="6" class="bg-slate-50">
                    <ng-container [ngTemplateOutlet]="editor" />
                  </td>
                </tr>
              }
            } @empty {
              <tr><td colspan="6" class="text-slate-500">Import a statement of this card to see its cycles.</td></tr>
            }
          </tbody>
        </table>
      </div>
    }

    <ng-template #editor>
      @if (around().length) {
        <p class="mb-2 text-sm">Check or fill in the {{ figure() }} of these files, then recalculate.</p>
        <div class="mb-2 flex flex-wrap items-end gap-4 text-sm">
          @for (s of around(); track s.id) {
            <label>{{ s.statementDate }} · {{ s.fileName }}<br>
              <input type="number" step="0.01" class="field w-40" [attr.aria-label]="figure() + ' on ' + s.statementDate"
                     [ngModel]="drafts()[s.id]" (ngModelChange)="draft(s.id, $event)">
            </label>
          }
        </div>
        <button mat-flat-button (click)="recalculate()">Save and recalculate</button>
        <button mat-button (click)="editing.set('')">Cancel</button>
      } @else {
        <p class="text-sm">No file was imported around this cycle, so there is no balance to enter.</p>
      }
    </ng-template>
  `,
})
export class CardCycleComponent {
  protected readonly store = inject(LedgerStore);

  private readonly ui = inject(UiService);

  protected readonly cardId = signal('');
  protected readonly all = 'all';
  /** What is being edited: a cycle's closing date, `all`, or nothing. */
  protected readonly editing = signal('');
  protected readonly around = signal<Statement[]>([]);
  protected readonly drafts = signal<Record<string, number | null>>({});
  protected readonly card = computed(() =>
    this.store.cards().find(c => c.id === this.cardId()) ?? this.store.cards()[0]);
  private readonly entries = computed(() => this.store.entries().filter(e => e.accountId === this.card()?.id));

  protected readonly open = computed(() => {
    const cycle = openCycle(this.card()?.closingDay ?? 15, today());
    const inCycle = this.entries().filter(e => e.status !== 'void' && e.date >= cycle.start && e.date <= cycle.end);
    return {
      cycle,
      count: inCycle.length,
      spent: inCycle.filter(e => e.amountPen < 0).reduce((s, e) => s + e.amountPen, 0),
      paid: inCycle.filter(e => e.amountPen > 0).reduce((s, e) => s + e.amountPen, 0),
    };
  });

  protected readonly follow = computed(() => {
    const card = this.card();
    return card ? balanceCheck(card, this.store.statements(), this.store.entries()) : undefined;
  });

  protected readonly rows = computed(() => {
    const card = this.card();
    return card ? cycleLedger(card, this.store.statements(), this.store.entries()).reverse() : [];
  });

  protected readonly figure = computed(() => {
    const card = this.card();
    return card && usesAvailableLine(card) ? 'available line' : 'amount owed';
  });

  protected toggle(cycle: Cycle): void {
    this.edit(cycle.end, statementsAround(this.card()!, cycle, this.store.statements()));
  }

  protected toggleAll(): void {
    const files = this.store.statements()
      .filter(s => s.accountId === this.card()!.id)
      .sort((a, b) => a.statementDate.localeCompare(b.statementDate) || a.importedAt.localeCompare(b.importedAt));
    this.edit(this.all, files);
  }

  private edit(what: string, files: Statement[]): void {
    if (this.editing() === what) {
      this.editing.set('');
      return;
    }
    const card = this.card()!;
    this.around.set(files);
    // Stored balances are negative debts; show them the way they are typed.
    this.drafts.set(Object.fromEntries(
      files.map(s => [s.id, s.balance === undefined ? null : owedFor(card, -s.balance) / 100])));
    this.editing.set(what);
  }

  protected draft(id: string, value: number | null): void {
    this.drafts.update(d => ({ ...d, [id]: value }));
  }

  /** Saves the typed balances; every interest figure follows from them. A blank field leaves its file unchanged. */
  protected async recalculate(): Promise<void> {
    const card = this.card()!;
    const changed = this.around().flatMap(s => {
      const typed = this.drafts()[s.id];
      if (typed === null || typed === undefined) return [];
      const balance = -owedFor(card, toCents(typed));
      return balance === s.balance ? [] : [{ ...s, balance }];
    });
    const what = this.editing();
    try {
      if (changed.length) await this.store.write(r => r.put('statements', ...changed));
      this.editing.set('');
      const missing = this.rows().filter(r =>
        r.status === 'closed' && r.interest === null && (what === this.all || r.cycle.end === what)).length;
      this.ui.success(!missing ? 'Recalculated.'
        : `Recalculated. ${missing === 1 ? '1 closed cycle has' : `${missing} closed cycles have`} no interest figure; see the notes.`);
    } catch (error) {
      this.ui.error(error);
    }
  }
}
