import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { AccountsSettingsComponent } from './accounts-settings.component';
import { AliasesSettingsComponent } from './aliases-settings.component';
import { BackupSettingsComponent } from './backup-settings.component';
import { CategoriesSettingsComponent } from './categories-settings.component';
import { RulesSettingsComponent } from './rules-settings.component';

@Component({
  selector: 'app-settings',
  imports: [
    MatButtonModule, AccountsSettingsComponent, AliasesSettingsComponent, BackupSettingsComponent,
    CategoriesSettingsComponent, RulesSettingsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="page-title">Settings</h1>
    <div class="mb-4 flex gap-2">
      @for (name of tabs; track name) {
        @if (tab() === name) { <button mat-flat-button>{{ name }}</button> }
        @else { <button mat-stroked-button (click)="tab.set(name)">{{ name }}</button> }
      }
    </div>
    @switch (tab()) {
      @case ('Accounts') { <app-accounts-settings /> }
      @case ('Categories') { <app-categories-settings /> }
      @case ('Rules') { <app-rules-settings /> }
      @case ('Aliases') { <app-aliases-settings /> }
      @case ('Backup') { <app-backup-settings /> }
    }
  `,
})
export class SettingsComponent {
  protected readonly tabs = ['Accounts', 'Categories', 'Rules', 'Aliases', 'Backup'];
  protected readonly tab = signal('Accounts');
}
