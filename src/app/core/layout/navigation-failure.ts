import { ErrorHandler, inject, Injectable, signal } from '@angular/core';
import { NavigationError, Router } from '@angular/router';
import { downloadProblem, Problem } from '../api/problem';
import { ProblemTexts } from '../i18n/problem-texts';
import { Overlays } from '../overlays/overlays';
import { AppRestart } from './app-restart';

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

  handle({ url, error }: NavigationError): void {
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
