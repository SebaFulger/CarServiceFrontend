import { InjectionToken } from '@angular/core';

export type Reading =
  /** The best comes first. Never empty, and at most four. */
  | { readonly outcome: 'found'; readonly candidates: readonly string[] }
  | { readonly outcome: 'nothing' }
  /** The person has closed the camera. */
  | { readonly outcome: 'cancelled' }
  /** The app may not use the camera. */
  | { readonly outcome: 'refused' };

export type Readable = 'plate' | 'vin';

/** Reads the plate or the VIN of a car from a photo, on the phone itself (ADR 0018). */
export interface PlateReader {
  /** Opens the camera. Call it straight from the click, or the system refuses. It saves and searches nothing. */
  read(what: Readable): Promise<Reading>;
}

/** Null in a browser, where people type. */
export const PLATE_READER = new InjectionToken<PlateReader | null>('PLATE_READER', {
  factory: () => null,
});
