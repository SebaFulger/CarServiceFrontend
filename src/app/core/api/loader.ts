import { computed, effect, inject, Signal, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, map, Observable, of, switchMap } from 'rxjs';
import { OFFLINE_COPY } from '../device/offline-copy';
import { UnsavedChanges } from '../layout/unsaved-changes';
import { Problem, toProblem } from './problem';

export interface Loader<Data> {
  readonly data: Signal<Data | undefined>;
  readonly problem: Signal<Problem | undefined>;
  readonly loading: Signal<boolean>;
  reload(): void;
}

interface State<Data> {
  readonly data?: Data;
  readonly problem?: Problem;
  readonly loading: boolean;
  /** It came from what the phone keeps, or failed for want of a signal. */
  readonly withoutSignal?: boolean;
}

/**
 * Loads data whenever the request changes, and cancels the request before it: an answer to an older
 * search never replaces a newer one. No request is sent while it is undefined. What a phone has shown without a
 * signal is asked for again as soon as there is one, unless that would undo what someone is typing.
 *
 * @param keep Whether the last answer stays while the next one is on its way.
 */
export function loader<Request, Data>(
  request: () => Request | undefined,
  send: (request: Request) => Observable<Data>,
  keep: (last: Data) => boolean = () => false,
): Loader<Data> {
  const state = signal<State<Data>>({ loading: true });
  const attempt = signal(0);
  /** The next attempt asks for the same again, so what is shown stays until the answer is here. */
  let quiet = false;
  const next = computed(() => ({ request: request(), attempt: attempt() }));
  const copy = inject(OFFLINE_COPY);
  const signalMissing = () => copy?.asOf() !== undefined;

  toObservable(next)
    .pipe(
      switchMap(({ request }): Observable<State<Data>> => {
        state.update(({ data }) => ({
          loading: true,
          data: data !== undefined && (quiet || keep(data)) ? data : undefined,
        }));
        quiet = false;
        return request === undefined
          ? EMPTY
          : send(request).pipe(
              map((data) => ({ loading: false, data, withoutSignal: signalMissing() })),
              catchError((error: unknown) =>
                of({ loading: false, problem: toProblem(error), withoutSignal: signalMissing() }),
              ),
            );
      }),
      takeUntilDestroyed(),
    )
    .subscribe((result) => {
      state.set(result);
    });

  if (copy !== null) {
    const unsavedChanges = inject(UnsavedChanges);
    effect(() => {
      if (copy.asOf() === undefined && untracked(state).withoutSignal && !unsavedChanges.exist()) {
        quiet = true;
        attempt.update((count) => count + 1);
      }
    });
  }

  return {
    data: computed(() => state().data),
    problem: computed(() => state().problem),
    loading: computed(() => state().loading),
    reload: () => {
      attempt.update((count) => count + 1);
    },
  };
}

/**
 * Loads a page of a list. The last one stays while the next is on its way, so that the list does not jump.
 * An empty one goes, because its text would pass for the answer to the new question.
 */
export function listLoader<Request, List extends { readonly totalItems: number }>(
  request: () => Request | undefined,
  send: (request: Request) => Observable<List>,
): Loader<List> {
  return loader(request, send, ({ totalItems }) => totalItems > 0);
}
