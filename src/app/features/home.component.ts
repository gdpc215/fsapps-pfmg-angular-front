import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LedgerStore } from '../data/ledger.store';
import { today } from '../domain/dates';
import { periodOf, recurringStatus, targetDate } from '../domain/recurring';
import { balanceCheck, latestBalance } from '../domain/totals';
import { MoneyPipe } from '../shared/money.pipe';
import { ImportSession } from './import/import-session';

@Component({
  selector: 'app-home',
  imports: [RouterLink, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="page-title">Home</h1>

    @if (waiting()) {
      <div class="warning">An import is waiting for you. <a class="underline" routerLink="/import">Continue</a></div>
    }
    @if (!store.entries().length) {
      <div class="panel">Nothing imported yet. <a class="text-blue-700 underline" routerLink="/import">Import your statements</a>.</div>
    }

    <div class="panel">
      <h2 class="panel-title">Accounts</h2>
      <table class="grid-table">
        <thead><tr><th>Account</th><th class="num">Balance</th><th>As of</th><th>Last import</th><th>Check since previous balance</th></tr></thead>
        <tbody>
          @for (row of accounts(); track row.account.id) {
            <tr>
              <td><a class="text-blue-700 hover:underline" routerLink="/ledger" [queryParams]="{ account: row.account.id }">{{ row.account.name }}</a></td>
              <td class="num">
                @if (row.balance) {
                  @if (row.account.kind === 'card') { owe {{ -row.balance.balance! | money: row.account.currency }} }
                  @else { {{ row.balance.balance | money: row.account.currency }} }
                } @else { — }
              </td>
              <td>{{ row.balance?.statementDate ?? '—' }}</td>
              <td>{{ row.lastImport ?? '—' }}</td>
              <td>
                @if (row.check; as check) {
                  @if (check.difference === 0) { <span class="text-green-700">adds up</span> }
                  @else { <span class="text-amber-700">{{ check.difference | money: row.account.currency }} unexplained</span> }
                } @else { — }
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>

    <div class="panel">
      <h2 class="panel-title">Recurring payments due</h2>
      @for (item of due(); track item.id) {
        <div class="text-sm">{{ item.name }} <span class="text-slate-500">due {{ item.due }}</span></div>
      } @empty {
        <div class="text-sm text-slate-500">Nothing due.</div>
      }
    </div>

    <div class="panel">
      <h2 class="panel-title">To tidy up</h2>
      <div class="text-sm">
        <a class="text-blue-700 underline" routerLink="/ledger" [queryParams]="{ category: 'none' }">{{ uncategorized() }} uncategorized entries</a>
        · {{ pending() }} pending
      </div>
    </div>
  `,
})
export class HomeComponent {
  protected readonly store = inject(LedgerStore);
  private readonly session = inject(ImportSession);

  protected readonly waiting = computed(() => !!this.session.queue().length && !this.session.finished());

  protected readonly accounts = computed(() => {
    const statements = this.store.statements();
    return this.store.accounts().map(account => ({
      account,
      balance: latestBalance(account.id, statements),
      lastImport: statements.filter(s => s.accountId === account.id).map(s => s.statementDate).sort().pop(),
      check: balanceCheck(account, statements, this.store.entries()),
    }));
  });

  protected readonly due = computed(() => {
    const { recurrings, matches } = this.store.state();
    const now = today();
    return recurrings.flatMap(r => {
      const period = periodOf(r, now);
      return recurringStatus(r, period, matches, now) === 'pending'
        ? [{ id: r.id, name: r.name, due: targetDate(r, period) }]
        : [];
    });
  });

  protected readonly uncategorized = computed(() =>
    this.store.entries().filter(e => !e.categoryId && e.status !== 'void').length);
  protected readonly pending = computed(() => this.store.entries().filter(e => e.status === 'pending').length);
}
