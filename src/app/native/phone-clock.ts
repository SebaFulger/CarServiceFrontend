import { Injectable, signal } from '@angular/core';
import { ServerClock } from '../core/device/server-clock';

/** So far off that people should hear about it. */
const NOTICEABLE_MS = 5 * 60_000;

/** The time of the server, as far as this phone can tell. People can set the clock of a phone to anything. */
@Injectable({ providedIn: 'root' })
export class PhoneClock extends ServerClock {
  /** How far the server is ahead of this phone, in milliseconds. */
  difference = 0;
  /** The server has told the time since the app was opened. Until then it is only as right as the last time. */
  isKnown = false;
  private readonly far = signal(false);
  readonly isWrong = this.far.asReadonly();

  override now(): number {
    return Date.now() + this.difference;
  }

  /** @param date What the server has written on an answer that has just arrived. */
  learn(date: string | null): void {
    const time = Date.parse(date ?? '');
    if (!Number.isNaN(time)) {
      this.difference = time - Date.now();
      this.isKnown = true;
      this.far.set(Math.abs(this.difference) > NOTICEABLE_MS);
    }
  }
}
