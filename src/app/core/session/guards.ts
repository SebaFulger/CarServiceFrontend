import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { Role } from '../api/models';
import { Language } from '../i18n/language';
import { FIRST_PAGE } from '../layout/first-page';
import { withoutSearch } from './return-url';
import { Session } from './session';

export const signedInGuard: CanActivateFn = async (_route, state) => {
  const session = inject(Session);
  const router = inject(Router);
  await session.settled;
  return (
    session.status() === 'authenticated' ||
    router.createUrlTree(['/sign-in'], {
      queryParams: { returnUrl: withoutSearch(router, state.url) },
    })
  );
};

export const signedOutGuard: CanActivateFn = async () => {
  const session = inject(Session);
  const router = inject(Router);
  await session.settled;
  return session.status() === 'anonymous' || router.createUrlTree([FIRST_PAGE]);
};

/** For pages that are open to everyone, but have to know whether someone is signed in. */
export const settledGuard: CanActivateFn = async () => {
  await inject(Session).settled;
  return true;
};

/** For pages that an app opens in the browser of a phone. Before they are there, or their text would come twice. */
export const languageGuard: CanActivateFn = async ({ queryParamMap }) => {
  await inject(Language).follow(queryParamMap);
  return true;
};

/** Hiding a page is a courtesy, the server decides. The address stays, so the page explains itself. */
export function roleGuard(...allowed: readonly Role[]): CanActivateFn {
  return () => {
    const role = inject(Session).user()?.role;
    return (
      (role !== undefined && allowed.includes(role)) ||
      new RedirectCommand(inject(Router).parseUrl('/no-access'), { skipLocationChange: true })
    );
  };
}
