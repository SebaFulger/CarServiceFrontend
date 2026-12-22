import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { apiUrl } from '../api/api-url';
import { toProblem } from '../api/problem';
import { Session } from './session';

/**
 * Adds the access token to requests for our API, and to nothing else. The auth endpoints ignore it and
 * must not get it: an expired one could block sign-in or refresh.
 */
export const sessionInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith(apiUrl('/')) || request.url.startsWith(apiUrl('/auth/'))) {
    return next(request);
  }
  const session = inject(Session);
  const token = session.accessToken;
  return next(withToken(request, token)).pipe(
    catchError((error: unknown) => {
      if (!isUnauthenticated(error)) {
        return throwError(() => error);
      }
      return from(session.renew(token)).pipe(
        switchMap((renewed) => next(withToken(request, renewed))),
        catchError((retryError: unknown) => {
          if (isUnauthenticated(retryError)) {
            session.end();
          }
          return throwError(() => retryError);
        }),
      );
    }),
    catchError((error: unknown) => {
      // The role may have been changed by an owner since it was last read.
      if (toProblem(error).code === 'FORBIDDEN' && request.url !== apiUrl('/users/me')) {
        session.reloadUser().catch(() => undefined);
      }
      return throwError(() => error);
    }),
  );
};

function withToken(request: HttpRequest<unknown>, token: string | undefined): HttpRequest<unknown> {
  return token === undefined
    ? request
    : request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
}

function isUnauthenticated(error: unknown): boolean {
  return error instanceof HttpErrorResponse && toProblem(error).code === 'UNAUTHENTICATED';
}
