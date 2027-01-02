import {
  provideHttpClient,
  withFetch,
  withInterceptors,
  withNoXsrfProtection,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { CanActivateFn, Routes } from '@angular/router';
import { timeoutInterceptor } from '../../core/api/timeout-interceptor';
import { AppRestart } from '../../core/layout/app-restart';
import { Session } from '../../core/session/session';
import { AdminArea } from './admin-area';
import { FeaturePage } from './feature-page';
import { ShopList } from './shop-list';
import { ShopPage } from './shop-page';

/** Whoever comes from a page of the app gets a fresh one, so the session of a shop is not in memory here. */
const withoutShopGuard: CanActivateFn = async (_route, state) => {
  const session = inject(Session);
  const restart = inject(AppRestart);
  await session.settled;
  if (session.status() === 'authenticated') {
    restart.at(state.url);
    return false;
  }
  return true;
};

/**
 * The pages of a platform admin (ADR 0009). They have an HTTP client of their own: it knows nothing of the token of a
 * shop and of its interceptors, and sends no cookies.
 */
export const adminRoutes: Routes = [
  {
    path: '',
    component: AdminArea,
    canActivate: [withoutShopGuard],
    providers: [
      provideHttpClient(
        withFetch(),
        withNoXsrfProtection(),
        withInterceptors([timeoutInterceptor]),
      ),
    ],
    children: [
      { path: '', component: ShopList },
      { path: 'features/:feature', component: FeaturePage },
      { path: 'shops/:id', component: ShopPage },
    ],
  },
];
