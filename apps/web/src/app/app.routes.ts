import { Routes } from '@angular/router';
import { Home } from './home';

export const routes: Routes = [
  { path: '', component: Home },
  // For measurements: /dev/cards?count=500
  { path: 'dev/cards', loadComponent: () => import('./dev/cards-page').then((m) => m.CardsPage) },
  { path: '**', redirectTo: '' },
];
