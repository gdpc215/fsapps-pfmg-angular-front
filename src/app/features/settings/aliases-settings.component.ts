import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { LedgerStore } from '../../data/ledger.store';
import { newId } from '../../domain/ids';
import { Alias } from '../../domain/types';

@Component({
  selector: 'app-aliases-settings',
  imports: [MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="mb-3 text-sm text-slate-500">Descriptions that mean the same merchant, one per line. They help the import
      recognize a movement whose description changed.</p>
    @for (alias of store.state().aliases; track alias.id) {
      <div class="panel max-w-xl">
        <input class="field mb-2 w-full" aria-label="Alias name" [value]="alias.name" (change)="save(alias, { name: $any($event.target).value })">
        <textarea class="field h-24 w-full" aria-label="Descriptions" [value]="alias.strings.join('\\n')" (change)="saveStrings(alias, $any($event.target).value)"></textarea>
        <button mat-button (click)="remove(alias)">Delete</button>
      </div>
    }
    <button mat-stroked-button (click)="add()">Add alias</button>
  `,
})
export class AliasesSettingsComponent {
  protected readonly store = inject(LedgerStore);

  protected save(alias: Alias, patch: Partial<Alias>): void {
    void this.store.write(r => r.put('aliases', { ...alias, ...patch }));
  }

  protected saveStrings(alias: Alias, value: string): void {
    this.save(alias, { strings: value.split('\n').map(s => s.trim()).filter(Boolean) });
  }

  protected add(): void {
    this.save({ id: newId(), name: 'New alias', strings: [] }, {});
  }

  protected remove(alias: Alias): void {
    void this.store.write(r => r.remove('aliases', alias.id));
  }
}
