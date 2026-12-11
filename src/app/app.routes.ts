import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', title: 'Home', loadComponent: () => import('./features/home.component').then(m => m.HomeComponent) },
  { path: 'import', title: 'Import', loadComponent: () => import('./features/import/import.component').then(m => m.ImportComponent) },
  { path: 'ledger', title: 'Ledger', loadComponent: () => import('./features/ledger.component').then(m => m.LedgerComponent) },
  { path: 'card-cycle', title: 'Card cycle', loadComponent: () => import('./features/card-cycle.component').then(m => m.CardCycleComponent) },
  { path: 'month', title: 'Month', loadComponent: () => import('./features/month.component').then(m => m.MonthComponent) },
  { path: 'recurring', title: 'Recurring', loadComponent: () => import('./features/recurring.component').then(m => m.RecurringComponent) },
  { path: 'settings', title: 'Settings', loadComponent: () => import('./features/settings/settings.component').then(m => m.SettingsComponent) },
  { path: '**', redirectTo: '' },
];
