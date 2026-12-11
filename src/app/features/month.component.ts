import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { LedgerStore } from '../data/ledger.store';
import { addMonths, today } from '../domain/dates';
import { CategoryTotal, totals } from '../domain/totals';
import { MoneyPipe } from '../shared/money.pipe';

interface Group {
  name: string;
  total: number;
  rows: (CategoryTotal & { name: string })[];
}

@Component({
  selector: 'app-month',
  imports: [MatButtonModule, RouterLink, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="page-title">Month</h1>
    <div class="mb-4 flex items-center gap-2">
      <button mat-stroked-button (click)="move(-1)">Previous</button>
      <strong class="w-24 text-center">{{ month() }}</strong>
      <button mat-stroked-button (click)="move(1)" [disabled]="month() >= current">Next</button>
    </div>

    <div class="mb-4 grid max-w-2xl grid-cols-3 gap-3">
      <div class="panel"><div class="panel-title">Income</div><div class="text-xl text-green-700">{{ data().income | money }}</div></div>
      <div class="panel"><div class="panel-title">Expense</div><div class="text-xl text-red-700">{{ -data().expense | money }}</div></div>
      <div class="panel"><div class="panel-title">Net</div><div class="text-xl">{{ data().income + data().expense | money }}</div></div>
    </div>
    <p class="mb-3 text-sm text-slate-500">
      Own transfers and card payments are left out.
      @if (data().pendingCount) { Includes {{ data().pendingCount }} pending movements. }
    </p>

    <table class="grid-table max-w-2xl">
      <thead><tr><th>Category</th><th class="num">Entries</th><th class="num">Total</th></tr></thead>
      <tbody>
        @for (group of groups(); track group.name) {
          <tr class="bg-slate-50"><td><strong>{{ group.name }}</strong></td><td></td><td class="num"><strong>{{ group.total | money }}</strong></td></tr>
          @for (row of group.rows; track row.categoryId) {
            <tr>
              <td class="pl-6">
                <a class="text-blue-700 hover:underline" routerLink="/ledger"
                   [queryParams]="{ category: row.categoryId ?? 'none', month: month() }">{{ row.name }}</a>
              </td>
              <td class="num">{{ row.count }}</td>
              <td class="num">{{ row.total | money }}</td>
            </tr>
          }
        } @empty {
          <tr><td colspan="3" class="py-6 text-center text-slate-500">Nothing this month.</td></tr>
        }
      </tbody>
    </table>
  `,
})
export class MonthComponent {
  private readonly store = inject(LedgerStore);
  protected readonly current = today().slice(0, 7);
  protected readonly month = signal(this.current);

  protected readonly data = computed(() =>
    totals(this.store.entries().filter(e => e.date.startsWith(this.month())), this.store.categoriesById()));

  protected readonly groups = computed<Group[]>(() => {
    const categories = this.store.categoriesById();
    const groups = new Map<string, Group>();
    for (const row of this.data().byCategory) {
      const category = row.categoryId ? categories.get(row.categoryId) : undefined;
      const parent = category?.parentId ? categories.get(category.parentId) : category;
      const key = parent?.name ?? 'Uncategorized';
      const group = groups.get(key) ?? { name: key, total: 0, rows: [] };
      group.total += row.total;
      group.rows.push({ ...row, name: category?.name ?? 'Uncategorized' });
      groups.set(key, group);
    }
    return [...groups.values()].sort((a, b) => a.total - b.total);
  });

  protected move(delta: number): void {
    this.month.set(addMonths(this.month(), delta));
  }
}
