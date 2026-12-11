import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { LedgerStore } from '../data/ledger.store';

/** A native select grouped by category: light enough to repeat on every row of a long list. */
@Component({
  selector: 'app-category-select',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <select class="field w-full" [attr.aria-label]="label()" (change)="pick($event)">
      <option value="" [selected]="!value()">{{ emptyLabel() }}</option>
      @for (extra of extras(); track extra.value) {
        <option [value]="extra.value" [selected]="value() === extra.value">{{ extra.label }}</option>
      }
      @for (group of store.categoryGroups(); track group.parent.id) {
        <optgroup [label]="group.parent.name">
          <option [value]="group.parent.id" [selected]="value() === group.parent.id">{{ group.parent.name }} (general)</option>
          @for (child of group.children; track child.id) {
            <option [value]="child.id" [selected]="value() === child.id">{{ child.name }}</option>
          }
        </optgroup>
      }
    </select>
  `,
})
export class CategorySelectComponent {
  protected readonly store = inject(LedgerStore);
  readonly value = input<string | null>(null);
  readonly emptyLabel = input('Uncategorized');
  readonly label = input('Category');
  readonly extras = input<{ value: string; label: string }[]>([]);
  readonly valueChange = output<string | null>();

  protected pick(event: Event): void {
    this.valueChange.emit((event.target as HTMLSelectElement).value || null);
  }
}
