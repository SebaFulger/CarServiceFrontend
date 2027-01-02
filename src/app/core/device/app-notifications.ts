import { InjectionToken, Signal } from '@angular/core';

/** Whether this phone tells its owner about a new job (ADR 0019). */
export interface AppNotifications {
  /** What the person wants, and the system lets through. */
  readonly on: Signal<boolean>;
  /** The system shows nothing of this app, whatever we do. Only the person can change that, in its settings. */
  readonly refused: Signal<boolean>;
  /**
   * Counts up when one arrives while the app is open, and when one leads to the page that is open already: what is shown
   * may be out of date.
   */
  readonly news: Signal<number>;
  /** One has come, and what this phone keeps for places without a signal may still be from before it. */
  readonly copyMayBeBehind: Signal<boolean>;
  /** Resolves to what is true afterwards. Works without a signal: the server hears of it later. */
  turn(on: boolean): Promise<boolean>;
  openSettings(): void;
}

/** Null in a browser, and in an app that was built without them. */
export const APP_NOTIFICATIONS = new InjectionToken<AppNotifications | null>('APP_NOTIFICATIONS', {
  factory: () => null,
});
