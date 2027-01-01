import { inject, Injectable } from '@angular/core';

/** What time it is. The clock of a phone may be wrong, and the answers of the server say by how much. */
@Injectable({ providedIn: 'root', useFactory: () => inject(OwnClock) })
export abstract class ServerClock {
  /** In milliseconds, like `Date.now()`. */
  abstract now(): number;
}

@Injectable({ providedIn: 'root' })
class OwnClock extends ServerClock {
  now(): number {
    return Date.now();
  }
}
