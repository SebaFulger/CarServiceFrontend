import { firstValueFrom, fromEvent, Observable, of, takeUntil } from 'rxjs';

/**
 * Waits for an answer for as long as the same person is signed in, and then for nothing. The interceptor of the session
 * falls silent for good when a sitting ends, so whoever waits for longer than a page lives would wait for ever.
 *
 * @param sitting That of the person for whom it is asked, see `Session.sitting`.
 */
export function whileSignedIn<Answer>(
  sitting: AbortSignal,
  request: Observable<Answer>,
): Promise<Answer | undefined> {
  const end: Observable<unknown> = sitting.aborted ? of(undefined) : fromEvent(sitting, 'abort');
  return firstValueFrom(request.pipe(takeUntil(end)), { defaultValue: undefined });
}
