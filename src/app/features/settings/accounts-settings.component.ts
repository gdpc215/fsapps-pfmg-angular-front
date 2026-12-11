import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { LedgerStore } from '../../data/ledger.store';
import { newId } from '../../domain/ids';
import { toCents } from '../../domain/money';
import { Account } from '../../domain/types';
import { UiService } from '../../shared/ui.service';

@Component({
  selector: 'app-accounts-settings',
  imports: [MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="mb-2 text-sm text-slate-500">A file is assigned to the account whose pattern appears in its name. Separate patterns with commas. With a credit line set, a card's balance is entered as the available line. The arrows set the order accounts are listed in.</p>
    <table class="grid-table">
      <thead><tr><th>Order</th><th>Name</th><th>Kind</th><th>Currency</th><th>File name patterns</th><th>Credit line</th><th>Closing day</th><th>Payment day</th><th></th></tr></thead>
      <tbody>
        @for (a of store.accounts(); track a.id) {
          <tr>
            <td class="whitespace-nowrap">
              <button mat-icon-button [attr.aria-label]="'Move ' + a.name + ' up'" [disabled]="$first" (click)="move($index, -1)">
                <mat-icon>arrow_upward</mat-icon>
              </button>
              <button mat-icon-button [attr.aria-label]="'Move ' + a.name + ' down'" [disabled]="$last" (click)="move($index, 1)">
                <mat-icon>arrow_downward</mat-icon>
              </button>
            </td>
            <td><input class="field w-52" aria-label="Name" [value]="a.name" (change)="save(a, { name: $any($event.target).value.trim() || a.name })"></td>
            <td>
              <select class="field" aria-label="Kind" (change)="save(a, { kind: $any($event.target).value })">
                <option value="bank" [selected]="a.kind === 'bank'">Bank</option>
                <option value="card" [selected]="a.kind === 'card'">Card</option>
              </select>
            </td>
            <td>
              <select class="field" aria-label="Currency" (change)="save(a, { currency: $any($event.target).value })">
                <option value="PEN" [selected]="a.currency === 'PEN'">PEN</option>
                <option value="USD" [selected]="a.currency === 'USD'">USD</option>
              </select>
            </td>
            <td><input class="field w-64" aria-label="File name patterns" [value]="a.fileNamePatterns.join(', ')" (change)="savePatterns(a, $any($event.target).value)"></td>
            @if (a.kind === 'card') {
              <td><input type="number" min="0" step="0.01" class="field w-32" aria-label="Credit line" [value]="a.creditLimit === undefined ? '' : a.creditLimit / 100" (change)="saveLimit(a, $any($event.target).value)"></td>
              <td><input type="number" min="1" max="31" class="field w-20" aria-label="Closing day" [value]="a.closingDay ?? 15" (change)="saveDay(a, 'closingDay', $any($event.target).value)"></td>
              <td><input type="number" min="1" max="31" class="field w-20" aria-label="Payment day" [value]="a.paymentDay ?? 5" (change)="saveDay(a, 'paymentDay', $any($event.target).value)"></td>
            } @else {
              <td>—</td><td>—</td><td>—</td>
            }
            <td><button mat-button (click)="remove(a)">Delete</button></td>
          </tr>
        }
      </tbody>
    </table>
    <button mat-stroked-button class="mt-3" (click)="add()">Add account</button>
  `,
})
export class AccountsSettingsComponent {
  protected readonly store = inject(LedgerStore);
  private readonly ui = inject(UiService);

  protected save(account: Account, patch: Partial<Account>): void {
    void this.store.write(r => r.put('accounts', { ...account, ...patch }));
  }

  protected move(index: number, step: -1 | 1): void {
    const ids = this.store.accounts().map(a => a.id);
    [ids[index], ids[index + step]] = [ids[index + step], ids[index]];
    void this.store.write(r => r.orderAccounts(ids));
  }

  protected savePatterns(account: Account, value: string): void {
    this.save(account, { fileNamePatterns: value.split(',').map(s => s.trim()).filter(Boolean) });
  }

  protected saveLimit(account: Account, value: string): void {
    const { creditLimit: _, ...rest } = account;
    const limit = value.trim() === '' ? undefined : toCents(Number(value));
    void this.store.write(r => r.put('accounts', limit && limit > 0 ? { ...rest, creditLimit: limit } : rest));
  }

  protected saveDay(account: Account, key: 'closingDay' | 'paymentDay', value: string): void {
    const day = Math.round(Number(value));
    if (day >= 1 && day <= 31) this.save(account, { [key]: day });
  }

  protected add(): void {
    this.save({ id: newId(), name: 'New account', kind: 'bank', currency: 'PEN', fileNamePatterns: [] }, {});
  }

  protected async remove(account: Account): Promise<void> {
    try {
      await this.store.write(r => r.deleteAccount(account.id));
    } catch (error) {
      this.ui.error(error);
    }
  }
}
