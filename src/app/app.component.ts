import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { LedgerStore } from './data/ledger.store';

@Component({
  selector: 'app-root',
  imports: [MatIconModule, RouterLink, RouterLinkActive, RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex h-full">
      <nav class="w-48 shrink-0 border-r border-slate-200 bg-slate-50 py-3">
        <div class="px-4 pb-3 font-semibold">PFMG</div>
        @for (link of links; track link.path) {
          <a class="flex items-center gap-2 px-4 py-2 text-sm hover:bg-slate-200"
             [routerLink]="link.path" routerLinkActive="bg-slate-200 !font-semibold"
             [routerLinkActiveOptions]="{ exact: link.path === '/' }">
            <mat-icon class="!text-lg !h-5 !w-5">{{ link.icon }}</mat-icon>{{ link.label }}
          </a>
        }
      </nav>
      <main class="flex-1 overflow-auto p-6">
        @if (failed()) {
          <p class="text-red-700">The database could not be opened: {{ failed() }}</p>
        } @else if (store.ready()) {
          <router-outlet />
        } @else {
          <p class="text-slate-500">Loading…</p>
        }
      </main>
    </div>
  `,
})
export class AppComponent {
  protected readonly store = inject(LedgerStore);
  protected readonly failed = signal('');
  protected readonly links = [
    { path: '/', label: 'Home', icon: 'home' },
    { path: '/import', label: 'Import', icon: 'upload_file' },
    { path: '/ledger', label: 'Ledger', icon: 'list_alt' },
    { path: '/card-cycle', label: 'Card cycle', icon: 'credit_card' },
    { path: '/month', label: 'Month', icon: 'calendar_month' },
    { path: '/recurring', label: 'Recurring', icon: 'repeat' },
    { path: '/settings', label: 'Settings', icon: 'settings' },
  ];

  constructor() {
    this.store.init().catch((error: Error) => this.failed.set(error.message));
  }
}
