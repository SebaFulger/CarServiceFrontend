import { InjectionToken, Signal } from '@angular/core';
import { Observable } from 'rxjs';

/** What a page may leave: the pages with files that are not saved, and a form for a job that is half filled in. */
type Part = 'files' | 'job';

export type LeftBehind = Readonly<Partial<Record<Part, unknown>>>;

/**
 * What the page of a phone writes down in case the system stops the app, which it does when memory is short, for example
 * behind the camera. It belongs to whoever is signed in.
 */
export interface PageMemory {
  /** From before this start. */
  readonly left: Signal<LeftBehind>;
  /** The app goes to the background. A phone may stop it there without another word. */
  readonly leaving: Observable<unknown>;
  /** The person knows, or goes on with it. */
  forget(part: Part): void;
  /** Without content there is nothing to remember any more. */
  write(part: Part, content?: object): void;
}

/** Null in a browser. A tab has a small storage of its own. */
export const PAGE_MEMORY = new InjectionToken<PageMemory | null>('PAGE_MEMORY', {
  factory: () => null,
});
