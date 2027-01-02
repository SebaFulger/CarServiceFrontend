import { Injectable, OnDestroy } from '@angular/core';
import { fromEvent, map, Observable } from 'rxjs';
import { SessionResponse } from '../api/models';

const NAME = 'carservice.session';
/** Longer than a request may take. By then the holder is most likely a tab that the phone has put to sleep. */
const LOCK_WAIT_MS = 15_000;

/** Why a tab has no session any more. */
export type EndReason = 'signed-out' | 'ended' | 'shop-closed' | 'account-deleted';

type TabMessage =
  | {
      readonly type: 'renewed';
      readonly session: SessionResponse;
      /** On the clock of this device. A phone hands out the message when it wakes up, long after it was sent. */
      readonly expiresAt: number;
    }
  | {
      readonly type: 'closed';
      readonly reason: EndReason;
      /** Left out by a tab that did not get as far as knowing it. */
      readonly sessionId?: string;
      /** Only for a shop that was closed: the moment after which everything is erased. */
      readonly erasedAfter?: string;
    };

/**
 * All tabs share one refresh cookie, so they have to agree on what happens to it. Messages reach only
 * tabs of this origin and are never stored, so the access token stays in memory.
 */
@Injectable({ providedIn: 'root' })
export class SessionTabs implements OnDestroy {
  private readonly channel = new BroadcastChannel(NAME);

  readonly messages: Observable<TabMessage> = fromEvent<MessageEvent<TabMessage>>(
    this.channel,
    'message',
  ).pipe(map((event) => event.data));

  tell(message: TabMessage): void {
    this.channel.postMessage(message);
  }

  /**
   * Runs work on the session cookie in one tab at a time. It is there to save requests: the API also
   * copes with parallel refreshes, so the work goes ahead when the lock is not to be had. Web Locks
   * need a secure context, which a phone lacks when it opens the development server by IP address.
   */
  async exclusively<T>(work: () => Promise<T>): Promise<T> {
    if (!('locks' in navigator)) {
      return work();
    }
    const signal = AbortSignal.timeout(LOCK_WAIT_MS);
    try {
      return await navigator.locks.request(NAME, { signal }, work);
    } catch (error) {
      if (error === signal.reason) {
        return work();
      }
      throw error;
    }
  }

  ngOnDestroy(): void {
    this.channel.close();
  }
}
