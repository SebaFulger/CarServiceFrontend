import { Routes } from '@angular/router';
import { TextKey } from './core/i18n/text-key';
import { signedInGuard, signedOutGuard } from './core/session/guards';

export const routes: Routes = [
  {
    path: 'sign-in',
    title: 'auth.signIn' satisfies TextKey,
    canActivate: [signedOutGuard],
    loadComponent: async () => (await import('./features/auth/sign-in')).SignIn,
  },
  {
    path: 'register',
    title: 'auth.registerTitle' satisfies TextKey,
    canActivate: [signedOutGuard],
    loadComponent: async () => (await import('./features/auth/register')).Register,
  },
  {
    path: '',
    loadComponent: async () => (await import('./core/layout/shell/shell')).Shell,
    canActivate: [signedInGuard],
    children: [
      {
        path: 'no-access',
        title: 'noAccess.title' satisfies TextKey,
        loadComponent: async () => (await import('./features/no-access/no-access')).NoAccess,
      },
    ],
  },
  {
    path: '**',
    title: 'notFound.title' satisfies TextKey,
    loadComponent: async () => (await import('./features/not-found/not-found')).NotFound,
  },
];
