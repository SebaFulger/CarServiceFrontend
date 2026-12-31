import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, concatMap, defer, NEVER, Observable, of, switchMap, throwError } from 'rxjs';
import { apiUrl } from '../api/api-url';
import { toProblem } from '../api/problem';
import { Session } from './session';

/**
 * Adds the access token to requests for our API, and to nothing else. The auth endpoints ignore it and
 * must not get it: an expired one could block sign-in or refresh. A link that a shop has sent a customer is open
 * to anyone, and who opens it is nobody's business.
 *
 * A request and its answer belong to the person who was signed in when it was sent. Once that is over the
 * request is not sent, not repeated and not answered, whoever is signed in by then.
 */
export const sessionInterceptor: HttpInterceptorFn = (request, next) => {
  const open = ['/auth/', '/share/', '/messages/link/'].some((path) =>
    request.url.startsWith(apiUrl(path)),
  );
  if (open || !request.url.startsWith(apiUrl('/'))) {
    return next(request);
  }
  const session = inject(Session);
  const { sitting, accessToken: token } = session;
  const send = (token: string | undefined) =>
    during(sitting, () => next(withToken(request, token)));
  const sendRenewed = () =>
    // Only once somebody waits for it. On a phone the copy may have answered already.
    defer(() => session.renew(token)).pipe(
      switchMap((renewed) => send(renewed)),
      catchError((error: unknown) => {
        if (isUnauthenticated(error)) {
          session.end();
        }
        return throwError(() => error);
      }),
    );
  // On a phone someone may be at work before the server has been reached.
  const waitsForServer = token === undefined && session.status() === 'authenticated';
  const answer = waitsForServer
    ? sendRenewed()
    : send(token).pipe(
        catchError((error: unknown) =>
          token === undefined || !isUnauthenticated(error)
            ? throwError(() => error)
            : sendRenewed(),
        ),
      );
  return answer.pipe(
    catchError((error: unknown) => {
      // The role may have been changed by an owner since it was last read.
      if (toProblem(error).code === 'FORBIDDEN' && request.url !== apiUrl('/users/me')) {
        session.reloadUser().catch(() => undefined);
      }
      return throwError(() => error);
    }),
  );
};

/**
 * Falls silent for good when the sitting ends. An error would not do: the code that waits would then go on
 * for a page that is closing, and could show the next person what the last one was doing.
 */
function during<T>(sitting: AbortSignal, start: () => Observable<T>): Observable<T> {
  const unlessOver = (result: () => Observable<T>) => (sitting.aborted ? NEVER : result());
  return defer(() => unlessOver(start)).pipe(
    concatMap((answer) => unlessOver(() => of(answer))),
    catchError((error: unknown) => unlessOver(() => throwError(() => error))),
  );
}

function withToken(request: HttpRequest<unknown>, token: string | undefined): HttpRequest<unknown> {
  return token === undefined
    ? request
    : request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
}

function isUnauthenticated(error: unknown): boolean {
  return error instanceof HttpErrorResponse && toProblem(error).code === 'UNAUTHENTICATED';
}
