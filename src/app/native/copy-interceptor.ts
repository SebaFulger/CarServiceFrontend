import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, defer, NEVER, of, switchMap, tap, throwError, timeout } from 'rxjs';
import { apiUrl } from '../core/api/api-url';
import { isOutcomeUnknown, toProblem } from '../core/api/problem';
import { Session } from '../core/session/session';
import { FROM_OUTBOX } from './from-outbox';
import { Question } from './offline-answers';
import { isTooOld } from './outdated';
import { PhoneClock } from './phone-clock';
import { PhoneCopy } from './phone-copy';

/** A weak signal can keep a request hanging. Someone in front of a car does not wait longer than this for the copy. */
const PATIENCE_MS = 5000;
/** The request may still be under way, but nobody waits for it any more. */
class OutOfPatience extends Error {}

const NOT_FOR_PAGES = ['/auth/', '/offline-copy'];

/**
 * Answers from the copy when the server does not (ADR 0017). It stands outside of the interceptor for the session, so it
 * also helps when there is no signal for a new token.
 */
export const copyInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith(apiUrl('/'))) {
    return next(request);
  }
  const copy = inject(PhoneCopy);
  const clock = inject(PhoneClock);
  const session = inject(Session);
  const { sitting } = session;
  const path = request.url.slice(apiUrl('').length);
  const forPages =
    !request.context.get(FROM_OUTBOX) && !NOT_FOR_PAGES.some((start) => path.startsWith(start));

  const asked = next(request).pipe(
    tap({
      next: (event) => {
        if (event instanceof HttpResponse) {
          clock.learn(event.headers.get('Date'));
          copy.heard();
        }
      },
      error: (error: unknown) => {
        if (!isUnreachable(error) && error instanceof HttpErrorResponse) {
          clock.learn(error.headers.get('Date'));
          copy.heard();
        }
      },
    }),
  );
  if (!forPages) {
    return asked;
  }
  const question: Question = {
    path,
    query: new Map(request.params.keys().map((key) => [key, request.params.get(key) ?? ''])),
  };
  const fromCopy = () =>
    request.method === 'GET' ? copy.answer(question) : Promise.resolve(undefined);
  return defer(fromCopy).pipe(
    switchMap((kept) => {
      if (kept === undefined) {
        // A PDF, for one, may take its time.
        return asked;
      }
      return copy.isServerSilent
        ? giveUp()
        : asked.pipe(timeout({ first: PATIENCE_MS, with: giveUp }));
    }),
    catchError((error: unknown) =>
      isUnreachable(error)
        ? defer(async () => {
            await copy.unheard(error instanceof OutOfPatience);
            return fromCopy();
          }).pipe(
            switchMap((kept) => {
              if (sitting.aborted) {
                return NEVER;
              }
              return kept === undefined
                ? throwError(() => lost(error))
                : of(new HttpResponse({ body: kept, status: 200, url: request.url }));
            }),
          )
        : throwError(() => error),
    ),
  );
};

const giveUp = () => throwError(() => new OutOfPatience());

/** A server that refuses this version is out of reach for good, but the copy can still be read (ADR 0020). */
function isUnreachable(error: unknown): boolean {
  return error instanceof OutOfPatience || isTooOld(error) || isOutcomeUnknown(toProblem(error));
}

/** Pages know a missing signal by this. */
function lost(error: unknown): unknown {
  return error instanceof OutOfPatience ? new HttpErrorResponse({ status: 0 }) : error;
}
