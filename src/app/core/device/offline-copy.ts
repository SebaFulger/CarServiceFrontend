import { InjectionToken, Signal } from '@angular/core';

/** What a phone keeps to read in places without a signal (ADR 0017). It answers requests by itself. */
export interface OfflineCopy {
  /**
   * Set as long as pages may show the copy: when the server answered last, in milliseconds by its clock. Undefined
   * with a signal.
   */
  readonly asOf: Signal<number | undefined>;
  /** False if the shop has more vehicles than fit: then only those changed last are here, with their jobs. */
  readonly complete: Signal<boolean>;
}

/** Null in a browser, which keeps nothing. */
export const OFFLINE_COPY = new InjectionToken<OfflineCopy | null>('OFFLINE_COPY', {
  factory: () => null,
});
