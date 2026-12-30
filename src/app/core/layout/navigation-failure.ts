import { ErrorHandler, inject, Injectable, signal } from '@angular/core';
import { NavigationError, NavigationStart, Router } from '@angular/router';
import { filter, takeUntil, timer } from 'rxjs';
import { downloadProblem, Problem } from '../api/problem';
import { ProblemTexts } from '../i18n/problem-texts';
import { Overlays } from '../overlays/overlays';
import { AppRestart } from './app-restart';
import { pathOf } from './path-of';

/**
 * What Safari says of a script that could not be fetched, and also of one that it has given up itself because the
 * person has just left for another address.
 */
const PERHAPS_LEFT = 'Importing a module script failed.';
/** Mostly enough for the page of the other address to arrive, which ends this one and its timers. */
const PAUSE_MS = 2_000;

/**
 * A page did not open. Most likely it could not be downloaded, either because there is no signal or because
 * a new version of the app has replaced the files of the one that is running.
 */
@Injectable({ providedIn: 'root' })
export class NavigationFailure {
  private readonly router = inject(Router);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly overlays = inject(Overlays);
  private readonly problemTexts = inject(ProblemTexts);
  private readonly restart = inject(AppRestart);
  private readonly problem = signal<Problem | undefined>(undefined);

  /** Set when not even the first page has opened, so there is nothing to go back to. */
  readonly atStart = this.problem.asReadonly();

  handle(failure: NavigationError): void {
    const error: unknown = failure.error;
    if (!(error instanceof TypeError && error.message === PERHAPS_LEFT)) {
      this.act(failure);
      return;
    }
    // Starting again at once would take the person back from where they are going.
    // A list may only be making up for a change of its own address, and nobody has moved on then.
    const movedOn = this.router.events.pipe(
      filter(
        (event) =>
          event instanceof NavigationStart && pathOf(event.url) !== pathOf(this.router.url),
      ),
    );
    timer(PAUSE_MS)
      .pipe(takeUntil(movedOn))
      .subscribe(() => {
        this.act(failure);
      });
  }

  private act({ url, error }: NavigationError): void {
    // A bug in the page ends up here as well, and nobody would look for it behind "no connection".
    this.errorHandler.handleError(error);
    if (!this.router.navigated) {
      // The page has only just come from the server, so it is not an old one.
      this.problem.set(downloadProblem('UNAVAILABLE'));
    } else if (navigator.onLine) {
      this.restart.at(url);
    } else {
      void this.overlays.notify(this.problemTexts.describe(downloadProblem()));
    }
  }
}
