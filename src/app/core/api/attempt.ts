import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, ErrorHandler, inject, signal } from '@angular/core';
import { Problem, toProblem } from './problem';

/**
 * What is to be done. It learns whether its page is still open, because by the end of a slow request the
 * person may be somewhere else and must not be moved from there.
 */
export type Work = (stillOpen: () => boolean) => Promise<void>;

/**
 * Something a person asks for that may fail, such as saving or deleting. While it is under way, asking
 * again does nothing. Create it where `inject` works.
 */
export class Attempt {
  private readonly page = inject(DestroyRef);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly running = signal(false);
  private readonly failure = signal<Problem | undefined>(undefined);

  readonly busy = this.running.asReadonly();
  readonly problem = this.failure.asReadonly();

  async run(work: Work): Promise<void> {
    if (this.running()) {
      return;
    }
    this.running.set(true);
    this.failure.set(undefined);
    try {
      await work(() => !this.page.destroyed);
    } catch (error) {
      if (!(error instanceof HttpErrorResponse)) {
        this.errorHandler.handleError(error);
      }
      this.failure.set(toProblem(error));
    } finally {
      this.running.set(false);
    }
  }

  /** The problem has been explained elsewhere, or is no longer true. */
  forget(): void {
    this.failure.set(undefined);
  }
}
