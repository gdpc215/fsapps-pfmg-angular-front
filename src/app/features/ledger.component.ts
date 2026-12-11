import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { LedgerStore } from '../data/ledger.store';
import { today } from '../domain/dates';
import { newId } from '../domain/ids';
import { toCents, toPen } from '../domain/money';
import { Currency, Entry, EntryStatus, MatchType } from '../domain/types';
import { CategorySelectComponent } from '../shared/category-select.component';
import { MoneyPipe } from '../shared/money.pipe';
import { UiService } from '../shared/ui.service';

/** 0 shows everything on one page. */
const PAGE_SIZES = [25, 50, 100, 250, 500, 0];
const VIEW_KEY = 'pfmg.ledgerView';
const STATUS_LABELS: Record<EntryStatus, string> = { posted: 'Posted', pending: 'Pending', void: 'Removed' };
const UNCATEGORIZED = 'none';

interface Filters {
  account: string;
  category: string | null;
  text: string;
  from: string;
  to: string;
  min: number | null;
  max: number | null;
  status: '' | EntryStatus;
}

const NO_FILTERS: Filters = { account: '', category: null, text: '', from: '', to: '', min: null, max: null, status: '' };

interface View {
  pageSize: number;
  compact: boolean;
}

/** How the list was last shown. A convenience of this browser, not part of the ledger. */
function savedView(): View {
  const fallback: View = { pageSize: 50, compact: false };
  try {
    const saved = JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}') as Partial<View>;
    return {
      pageSize: PAGE_SIZES.includes(saved.pageSize!) ? saved.pageSize! : fallback.pageSize,
      compact: saved.compact === true,
    };
  } catch {
    return fallback;
  }
}

@Component({
  selector: 'app-ledger',
  imports: [FormsModule, MatButtonModule, MatIconModule, MatSlideToggleModule, CategorySelectComponent, MoneyPipe],
  templateUrl: './ledger.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LedgerComponent {
  protected readonly store = inject(LedgerStore);
  private readonly ui = inject(UiService);

  /** Query parameters, so other screens can link to a filtered ledger. */
  readonly account = input<string>();
  readonly category = input<string>();
  readonly month = input<string>();

  protected readonly filters = signal<Filters>(NO_FILTERS);
  protected readonly page = signal(0);
  protected readonly view = signal(savedView());
  protected readonly pageSizes = PAGE_SIZES;
  protected readonly statusLabels = STATUS_LABELS;
  protected readonly uncategorizedOption = [{ value: UNCATEGORIZED, label: 'Uncategorized only' }];

  protected readonly filtered = computed(() => {
    const f = this.filters();
    const text = f.text.trim().toLowerCase();
    const categories = this.store.categoriesById();
    return this.store.entries()
      .filter(e =>
        (!f.account || e.accountId === f.account) &&
        (!f.category ||
          (f.category === UNCATEGORIZED
            ? !e.categoryId
            : e.categoryId === f.category || categories.get(e.categoryId ?? '')?.parentId === f.category)) &&
        (!text || e.description.toLowerCase().includes(text) || e.note.toLowerCase().includes(text)) &&
        (!f.from || e.date >= f.from) &&
        (!f.to || e.date <= f.to) &&
        (f.min === null || Math.abs(e.amountPen) >= f.min * 100) &&
        (f.max === null || Math.abs(e.amountPen) <= f.max * 100) &&
        (!f.status || e.status === f.status))
      .sort((a, b) => b.date.localeCompare(a.date) || a.createdAt.localeCompare(b.createdAt));
  });

  protected readonly total = computed(() =>
    this.filtered().filter(e => e.status !== 'void').reduce((sum, e) => sum + e.amountPen, 0));
  protected readonly pages = computed(() => {
    const size = this.view().pageSize;
    return size ? Math.max(1, Math.ceil(this.filtered().length / size)) : 1;
  });
  protected readonly visible = computed(() => {
    const size = this.view().pageSize;
    if (!size) return this.filtered();
    const page = Math.min(this.page(), this.pages() - 1);
    return this.filtered().slice(page * size, (page + 1) * size);
  });

  protected adding: { accountId: string; date: string; description: string; amount: number | null; currency: Currency; rate: number | null } | null = null;
  protected ruling: { entryId: string; text: string; matchType: MatchType; categoryId: string | null } | null = null;

  constructor() {
    effect(() => {
      const account = this.account() ?? '';
      const category = this.category() ?? null;
      const month = this.month();
      untracked(() => this.filters.set({
        ...NO_FILTERS, account, category,
        ...(month ? { from: `${month}-01`, to: `${month}-31` } : {}),
      }));
    });
  }

  protected set<K extends keyof Filters>(key: K, value: Filters[K]): void {
    this.filters.update(f => ({ ...f, [key]: value }));
    this.page.set(0);
  }

  protected reset(): void {
    this.filters.set(NO_FILTERS);
    this.page.set(0);
  }

  protected setPageSize(pageSize: number): void {
    this.setView({ pageSize });
    this.page.set(0);
  }

  protected setCompact(compact: boolean): void {
    // The read-only list has nowhere to finish a half-made entry or rule.
    this.adding = null;
    this.ruling = null;
    this.setView({ compact });
  }

  private setView(patch: Partial<View>): void {
    this.view.update(v => ({ ...v, ...patch }));
    localStorage.setItem(VIEW_KEY, JSON.stringify(this.view()));
  }

  protected save(entry: Entry, patch: Partial<Entry>): void {
    void this.run(() => this.store.write(r => r.put('entries', { ...entry, ...patch })));
  }

  protected setCategory(entry: Entry, categoryId: string | null): void {
    this.save(entry, { categoryId, categorySource: 'manual' });
  }

  protected async remove(entry: Entry): Promise<void> {
    const ok = await this.ui.confirm({
      title: 'Delete entry?', message: `${entry.date} · ${entry.description}`, confirmLabel: 'Delete',
    });
    if (ok) await this.run(() => this.store.write(r => r.deleteEntry(entry.id)));
  }

  protected startAdding(): void {
    this.adding = {
      accountId: this.filters().account || this.store.accounts()[0]?.id || '',
      date: today(), description: '', amount: null, currency: 'PEN', rate: null,
    };
  }

  protected async addEntry(): Promise<void> {
    const draft = this.adding;
    if (!draft?.accountId || !draft.date || !draft.description.trim() || !draft.amount) {
      this.ui.error('Account, date, description and amount are required.');
      return;
    }
    await this.run(async () => {
      const amount = toCents(draft.amount!);
      await this.store.write(r => r.put<Entry>('entries', {
        id: newId(), accountId: draft.accountId, date: draft.date, description: draft.description.trim(),
        currency: draft.currency, amount, amountPen: toPen(amount, draft.currency, draft.rate ?? undefined),
        categoryId: null, categorySource: null, note: '', status: 'posted', source: 'manual',
        createdAt: new Date().toISOString(),
      }));
      this.adding = null;
    });
  }

  protected startRule(entry: Entry): void {
    this.ruling = {
      entryId: entry.id,
      text: entry.description.split(/\s{2,}/)[0].trim(),
      matchType: 'contains',
      categoryId: entry.categoryId,
    };
  }

  protected async saveRule(): Promise<void> {
    const draft = this.ruling;
    if (!draft?.text.trim() || !draft.categoryId) {
      this.ui.error('A rule needs a text and a category.');
      return;
    }
    await this.run(async () => {
      // A rule made from an entry goes first, so it wins over broader ones.
      const first = Math.min(10, ...this.store.state().rules.map(r => r.priority));
      await this.store.write(r => r.put('rules', {
        id: newId(), text: draft.text.trim(), matchType: draft.matchType, categoryId: draft.categoryId!, priority: first - 1,
      }));
      this.ruling = null;
      await this.applyRules();
    });
  }

  protected async applyRules(): Promise<void> {
    await this.run(async () => {
      const count = await this.store.write(r => r.applyRulesToUncategorized());
      this.ui.success(`${count} entries categorized.`);
    });
  }

  private async run(action: () => Promise<unknown>): Promise<void> {
    try {
      await action();
    } catch (error) {
      this.ui.error(error);
    }
  }
}
