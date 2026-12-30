import { Injectable } from '@angular/core';

/** The time of the server, as far as this phone can tell. People can set the clock of a phone to anything. */
@Injectable({ providedIn: 'root' })
export class PhoneClock {
  /** How far the server is ahead of this phone, in milliseconds. */
  difference = 0;

  now(): number {
    return Date.now() + this.difference;
  }

  /** @param date What the server has written on an answer that has just arrived. */
  learn(date: string | null): void {
    const time = Date.parse(date ?? '');
    if (!Number.isNaN(time)) {
      this.difference = time - Date.now();
    }
  }
}
