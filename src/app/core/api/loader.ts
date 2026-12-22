import { computed, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, map, Observable, of, switchMap } from 'rxjs';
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
}

interface Options {
  /** Keeps the last answer while the next one is on its way, so that a list does not jump. */
  readonly keepPrevious?: boolean;
}

/**
 * Loads data whenever the request changes, and cancels the request before it: an answer to an older
 * search never replaces a newer one. No request is sent while it is undefined.
 */
export function loader<Request, Data>(
  request: () => Request | undefined,
  send: (request: Request) => Observable<Data>,
  { keepPrevious = false }: Options = {},
): Loader<Data> {
  const state = signal<State<Data>>({ loading: true });
  const attempt = signal(0);
  const next = computed(() => ({ request: request(), attempt: attempt() }));

  toObservable(next)
    .pipe(
      switchMap(({ request }): Observable<State<Data>> => {
        state.update(({ data }) => ({ loading: true, data: keepPrevious ? data : undefined }));
        return request === undefined
          ? EMPTY
          : send(request).pipe(
              map((data) => ({ loading: false, data })),
              catchError((error: unknown) => of({ loading: false, problem: toProblem(error) })),
            );
      }),
      takeUntilDestroyed(),
    )
    .subscribe((result) => {
      state.set(result);
    });

  return {
    data: computed(() => state().data),
    problem: computed(() => state().problem),
    loading: computed(() => state().loading),
    reload: () => {
      attempt.update((count) => count + 1);
    },
  };
}
