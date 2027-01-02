import { InjectionToken, Signal } from '@angular/core';

/** The lock of the app with a finger, a face or the code of the phone (ADR 0016). */
export interface AppLock {
  /** False if the phone has none of the three set up. */
  readonly possible: Signal<boolean>;
  readonly on: Signal<boolean>;
  /** The system hides the app from screenshots as well while the lock is on. Only Android ties the two together. */
  readonly hidesScreen: boolean;
  /** Asks for the finger first, also to switch it off. Resolves to what is true afterwards. */
  turn(on: boolean): Promise<boolean>;
}

/** Null in a browser, which has nothing to lock. */
export const APP_LOCK = new InjectionToken<AppLock | null>('APP_LOCK', { factory: () => null });
