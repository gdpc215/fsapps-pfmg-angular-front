import { computed, Injectable, signal } from '@angular/core';
import { compareAccounts } from '../domain/accounts';
import { Category } from '../domain/types';
import { EMPTY_SNAPSHOT, Snapshot } from './db';
import { Repository } from './repository';

export interface CategoryGroup {
  parent: Category;
  children: Category[];
}

/**
 * The whole ledger in memory (a few thousand rows). Screens read the signals; writes go through
 * `write`, which reloads.
 */
@Injectable({ providedIn: 'root' })
export class LedgerStore {
  readonly repository = new Repository();
  private readonly snapshot = signal<Snapshot>(EMPTY_SNAPSHOT);
  readonly ready = signal(false);

  readonly state = this.snapshot.asReadonly();
  readonly accounts = computed(() => [...this.snapshot().accounts].sort(compareAccounts));
  readonly cards = computed(() => this.accounts().filter(a => a.kind === 'card'));
  readonly entries = computed(() => this.snapshot().entries);
  readonly statements = computed(() => this.snapshot().statements);

  readonly accountsById = computed(() => new Map(this.snapshot().accounts.map(a => [a.id, a])));
  readonly categoriesById = computed(() => new Map(this.snapshot().categories.map(c => [c.id, c])));

  readonly categoryGroups = computed<CategoryGroup[]>(() => {
    const all = [...this.snapshot().categories].sort((a, b) => a.name.localeCompare(b.name));
    return all.filter(c => !c.parentId).map(parent => ({ parent, children: all.filter(c => c.parentId === parent.id) }));
  });

  async init(): Promise<void> {
    await this.repository.seedIfEmpty();
    await this.refresh();
    this.ready.set(true);
    // Ask the browser not to evict the database when disk space runs low.
    void navigator.storage?.persist?.();
  }

  async write<T>(operation: (repository: Repository) => Promise<T>): Promise<T> {
    try {
      return await operation(this.repository);
    } finally {
      await this.refresh();
    }
  }

  categoryLabel(id: string | null): string {
    const category = id ? this.categoriesById().get(id) : undefined;
    if (!category) return 'Uncategorized';
    const parent = category.parentId ? this.categoriesById().get(category.parentId) : undefined;
    return parent ? `${parent.name} / ${category.name}` : category.name;
  }

  accountName(id: string): string {
    return this.accountsById().get(id)?.name ?? '?';
  }

  private async refresh(): Promise<void> {
    this.snapshot.set(await this.repository.load());
  }
}
