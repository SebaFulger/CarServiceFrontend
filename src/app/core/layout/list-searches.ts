import { effect, inject, Injectable, signal } from '@angular/core';
import { Session } from '../session/session';

/**
 * What was last searched for in each list, and in all of them together. It can be a name or a phone number, so
 * unlike the filters it does not become part of the address, which browsers keep in their history. It lives
 * only here, in memory.
 */
@Injectable({ providedIn: 'root' })
export class ListSearches {
  readonly vehicles = signal('');
  readonly customers = signal('');
  readonly work = signal('');
  readonly everything = signal('');

  constructor() {
    const session = inject(Session);
    effect(() => {
      // The next person on this device must not see it. Any earlier, the list that is still open would ask
      // for everything once more, for nobody.
      if (session.status() === 'authenticated') {
        this.forget();
      }
    });
  }

  /** Also for a customer who was erased, because their name was most likely searched for. */
  forget(): void {
    [this.vehicles, this.customers, this.work, this.everything].forEach((search) => {
      search.set('');
    });
  }
}
