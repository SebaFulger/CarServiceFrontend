import { computed, effect, inject, Signal, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, map, Observable, of, switchMap } from 'rxjs';
import { APP_NOTIFICATIONS } from '../device/app-notifications';
import { OFFLINE_COPY } from '../device/offline-copy';
import { OUTBOX } from '../device/outbox';
import { UnsavedChanges } from '../layout/unsaved-changes';
import { Problem, toProblem } from './problem';

export interface Loader<Data> {
  readonly data: Signal<Data | undefined>;
  readonly problem: Signal<Problem | undefined>;
  readonly loading: Signal<boolean>;
  /** What is shown is what a phone has kept, which does not know everything. */
  readonly withoutSignal: Signal<boolean>;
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
 * signal is asked for again as soon as there is one, and all of it once something that waited has been sent or a
 * notification has arrived, unless that would undo what someone is typing.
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
        state.update(({ data, withoutSignal }) => ({
          loading: true,
          data: data !== undefined && (quiet || keep(data)) ? data : undefined,
          withoutSignal,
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

  const outbox = inject(OUTBOX);
  const notifications = inject(APP_NOTIFICATIONS);
  if (copy !== null || outbox !== null) {
    const unsavedChanges = inject(UnsavedChanges);
    const refresh = () => {
      if (!unsavedChanges.exist()) {
        quiet = true;
        attempt.update((count) => count + 1);
      }
    };
    effect(() => {
      const isBack = copy?.asOf() === undefined;
      const { withoutSignal, loading } = untracked(state);
      if (isBack && withoutSignal && !loading) {
        refresh();
      }
    });
    let waiting = 0;
    effect(() => {
      const before = waiting;
      waiting = outbox?.entries().length ?? 0;
      // Something has reached the server, and only there it gets its total and its place in a list.
      if (waiting < before) {
        refresh();
      }
    });
    let heard = untracked(() => notifications?.news() ?? 0);
    effect(() => {
      const before = heard;
      heard = notifications?.news() ?? 0;
      if (heard > before) {
        refresh();
      }
    });
  }

  return {
    data: computed(() => state().data),
    problem: computed(() => state().problem),
    loading: computed(() => state().loading),
    withoutSignal: computed(() => state().withoutSignal === true),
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
