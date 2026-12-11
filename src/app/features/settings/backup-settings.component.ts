import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { LedgerStore } from '../../data/ledger.store';
import { today } from '../../domain/dates';
import { UiService } from '../../shared/ui.service';

@Component({
  selector: 'app-backup-settings',
  imports: [MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="panel max-w-xl">
      <h2 class="panel-title">Backup</h2>
      <p class="mb-3 text-sm">All data lives in this browser. Export a backup after importing.</p>
      <button mat-flat-button (click)="export()">Export backup</button>
      <label class="ml-4 text-sm">Restore (replaces everything):
        <input type="file" accept=".json" (change)="restore($event)">
      </label>
    </div>
    <div class="panel max-w-xl">
      <h2 class="panel-title">Reset</h2>
      <p class="mb-3 text-sm">Deletes everything and recreates the default accounts, categories and rules.</p>
      <button mat-stroked-button (click)="reset()">Reset all data</button>
    </div>
  `,
})
export class BackupSettingsComponent {
  private readonly store = inject(LedgerStore);
  private readonly ui = inject(UiService);

  protected async export(): Promise<void> {
    const backup = await this.store.repository.exportBackup();
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `pfmg-backup-${today()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  protected async restore(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const ok = await this.ui.confirm({
      title: 'Restore backup?', message: `Replaces all current data with ${file.name}.`, confirmLabel: 'Restore',
    });
    if (!ok) return;
    try {
      const data = JSON.parse(await file.text());
      await this.store.write(r => r.restoreBackup(data));
      this.ui.success('Backup restored.');
    } catch (error) {
      this.ui.error(error);
    }
  }

  protected async reset(): Promise<void> {
    const ok = await this.ui.confirm({
      title: 'Reset all data?', message: 'This cannot be undone. Export a backup first.', confirmLabel: 'Reset',
    });
    if (!ok) return;
    await this.store.write(r => r.reset());
    this.ui.success('All data was reset.');
  }
}
