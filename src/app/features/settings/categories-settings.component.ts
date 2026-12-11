import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { LedgerStore } from '../../data/ledger.store';
import { newId } from '../../domain/ids';
import { Category, CategoryKind } from '../../domain/types';
import { UiService } from '../../shared/ui.service';

@Component({
  selector: 'app-categories-settings',
  imports: [MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="mb-3 text-sm text-slate-500">Categories of kind "transfer" are left out of income and expense.</p>
    <div class="mb-4 flex gap-2">
      <input #name class="field w-56" placeholder="New category" aria-label="New category">
      <button mat-stroked-button (click)="add(name.value, null, 'expense'); name.value = ''">Add category</button>
    </div>
    @for (group of store.categoryGroups(); track group.parent.id) {
      <details class="panel max-w-2xl">
        <summary class="cursor-pointer font-medium">{{ group.parent.name }} ({{ group.children.length }})</summary>
        <table class="grid-table mt-2">
          <tbody>
            @for (c of [group.parent].concat(group.children); track c.id) {
              <tr>
                <td [class.pl-8]="c.parentId">
                  <input class="field w-56" aria-label="Category name" [value]="c.name" (change)="save(c, { name: $any($event.target).value.trim() || c.name })">
                </td>
                <td>
                  <select class="field" aria-label="Kind" (change)="save(c, { kind: $any($event.target).value })">
                    <option value="expense" [selected]="c.kind === 'expense'">expense</option>
                    <option value="income" [selected]="c.kind === 'income'">income</option>
                    <option value="transfer" [selected]="c.kind === 'transfer'">transfer</option>
                  </select>
                </td>
                <td><button mat-button (click)="remove(c)">Delete</button></td>
              </tr>
            }
          </tbody>
        </table>
        <div class="mt-2 flex gap-2">
          <input #sub class="field w-56" placeholder="New subcategory" aria-label="New subcategory">
          <button mat-button (click)="add(sub.value, group.parent.id, group.parent.kind); sub.value = ''">Add</button>
        </div>
      </details>
    }
  `,
})
export class CategoriesSettingsComponent {
  protected readonly store = inject(LedgerStore);
  private readonly ui = inject(UiService);

  protected save(category: Category, patch: Partial<Category>): void {
    void this.store.write(r => r.put('categories', { ...category, ...patch }));
  }

  protected add(name: string, parentId: string | null, kind: CategoryKind): void {
    if (name.trim()) this.save({ id: newId(), name: name.trim(), parentId, kind }, {});
  }

  protected async remove(category: Category): Promise<void> {
    const ok = await this.ui.confirm({
      title: 'Delete category?',
      message: `"${category.name}", its subcategories and its rules. Their entries become uncategorized.`,
      confirmLabel: 'Delete',
    });
    if (ok) await this.store.write(r => r.deleteCategory(category.id));
  }
}
