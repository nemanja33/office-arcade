import type { Routes } from '@angular/router';

// Pre-wired so the web tickets add pages without editing this file in parallel.
export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./features/join/pages/join-page').then((m) => m.JoinPage),
  },
  {
    path: 'host/:code',
    loadComponent: () => import('./features/host/pages/host-page').then((m) => m.HostPage),
  },
  {
    path: 'play/:code',
    loadComponent: () => import('./features/phone/pages/phone-page').then((m) => m.PhonePage),
  },
];
