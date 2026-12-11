import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { LedgerStore } from '../../data/ledger.store';
import { newId } from '../../domain/ids';
import { MatchType, Rule } from '../../domain/types';
import { CategorySelectComponent } from '../../shared/category-select.component';
import { UiService } from '../../shared/ui.service';

@Component({
  selector: 'app-rules-settings',
  imports: [MatButtonModule, MatIconModule, CategorySelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="mb-3 text-sm text-slate-500">The first matching rule from the top wins.</p>
    <div class="mb-4 flex flex-wrap items-center gap-2">
      <select #type class="field" aria-label="Match type">
        <option value="contains">contains</option><option value="startsWith">starts with</option>
        <option value="endsWith">ends with</option><option value="equals">equals</option>
      </select>
      <input #text class="field w-56" placeholder="Description text" aria-label="Description text">
      <div class="w-56"><app-category-select [value]="newCategory()" emptyLabel="Choose category…" (valueChange)="newCategory.set($event)" /></div>
      <button mat-stroked-button (click)="add(text.value, $any(type.value)); text.value = ''">Add rule</button>
      <button mat-button (click)="apply()">Apply to uncategorized</button>
    </div>
    <table class="grid-table max-w-3xl">
      <tbody>
        @for (rule of rules(); track rule.id; let i = $index; let first = $first; let last = $last) {
          <tr>
            <td>{{ rule.matchType }}</td>
            <td><input class="field w-56" aria-label="Rule text" [value]="rule.text" (change)="save(rule, { text: $any($event.target).value.trim() || rule.text })"></td>
            <td class="w-64"><app-category-select [value]="rule.categoryId" (valueChange)="$event && save(rule, { categoryId: $event })" /></td>
            <td class="whitespace-nowrap">
              <button mat-icon-button aria-label="Move up" [disabled]="first" (click)="move(i, -1)"><mat-icon>arrow_upward</mat-icon></button>
              <button mat-icon-button aria-label="Move down" [disabled]="last" (click)="move(i, 1)"><mat-icon>arrow_downward</mat-icon></button>
              <button mat-icon-button aria-label="Delete" (click)="remove(rule)"><mat-icon>delete</mat-icon></button>
            </td>
          </tr>
        }
      </tbody>
    </table>
  `,
})
export class RulesSettingsComponent {
  protected readonly store = inject(LedgerStore);
  private readonly ui = inject(UiService);
  protected readonly newCategory = signal<string | null>(null);
  protected readonly rules = computed(() => [...this.store.state().rules].sort((a, b) => a.priority - b.priority));

  protected save(rule: Rule, patch: Partial<Rule>): void {
    void this.store.write(r => r.put('rules', { ...rule, ...patch }));
  }

  protected add(text: string, matchType: MatchType): void {
    const categoryId = this.newCategory();
    if (!text.trim() || !categoryId) {
      this.ui.error('A rule needs a text and a category.');
      return;
    }
    const priority = Math.max(0, ...this.rules().map(r => r.priority)) + 10;
    this.save({ id: newId(), text: text.trim(), matchType, categoryId, priority }, {});
  }

  protected move(index: number, delta: number): void {
    const ordered = [...this.rules()];
    const [rule] = ordered.splice(index, 1);
    ordered.splice(index + delta, 0, rule);
    void this.store.write(r => r.put('rules', ...ordered.map((item, i) => ({ ...item, priority: (i + 1) * 10 }))));
  }

  protected remove(rule: Rule): void {
    void this.store.write(r => r.remove('rules', rule.id));
  }

  protected async apply(): Promise<void> {
    const count = await this.store.write(r => r.applyRulesToUncategorized());
    this.ui.success(`${count} entries categorized.`);
  }
}
