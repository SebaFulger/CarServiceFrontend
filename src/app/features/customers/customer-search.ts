import { effect, inject, Injectable, signal } from '@angular/core';
import { Session } from '../../core/session/session';

/**
 * What was last searched for in the list of customers. It is a name or a phone number, so unlike other
 * searches it does not become part of the address, which browsers keep in their history.
 */
@Injectable({ providedIn: 'root' })
export class CustomerSearch {
  readonly text = signal('');

  constructor() {
    const session = inject(Session);
    effect(() => {
      // The next person on this device must not see it.
      if (session.status() === 'anonymous') {
        this.text.set('');
      }
    });
  }
}
