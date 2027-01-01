import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, defer, finalize, switchMap, throwError } from 'rxjs';
import { apiUrl } from '../core/api/api-url';
import { isOutcomeUnknown, toProblem } from '../core/api/problem';
import { PhoneSession } from './phone-session';

/** What the server says to somebody who has no account any more. */
const GONE: readonly string[] = ['UNAUTHENTICATED', 'SESSION_ENDED'];

/** Remembers that somebody wants their account deleted, because the answer to it can get lost. */
export const deletionInterceptor: HttpInterceptorFn = (request, next) => {
  if (request.method !== 'POST' || request.url !== apiUrl('/users/me/deletion')) {
    return next(request);
  }
  const phoneSession = inject(PhoneSession);
  return defer(() => phoneSession.noteDeletion()).pipe(
    switchMap(() => next(request)),
    catchError((error: unknown) => {
      const problem = toProblem(error);
      const isStillThere = !isOutcomeUnknown(problem) && !GONE.includes(problem.code);
      return defer(() => (isStillThere ? phoneSession.dropDeletion() : Promise.resolve())).pipe(
        switchMap(() => throwError(() => error)),
      );
    }),
    finalize(() => {
      phoneSession.deletionIsOver();
    }),
  );
};
