import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom, fromEvent, retry, takeUntil, throwError, timer } from 'rxjs';
import { AuthApi } from '../api/auth-api';
import { CurrentUser, LoginRequest, SessionResponse } from '../api/models';
import { isConnectionProblem, Problem, toProblem } from '../api/problem';
import { UsersApi } from '../api/users-api';
import { AppRestart } from '../layout/app-restart';
import { DeviceStorage } from '../storage/device-storage';
import { EndReason, SessionTabs } from './session-tabs';

type State =
  | { readonly status: 'restoring'; readonly problem?: Problem }
  | {
      readonly status: 'authenticated';
      readonly sessionId: string;
      readonly accessToken: string;
      readonly expiresAt: number;
      readonly user: CurrentUser;
    }
  | {
      readonly status: 'anonymous';
      readonly reason?: EndReason;
      readonly erasedAfter?: string;
    };

const RETRY_DELAY_MS = 1000;
/**
 * The API looks at the token again once a file has arrived in full, so it has to outlast the sending. Safari
 * reports a refusal on the way as a broken connection, and nobody could tell the two apart then.
 */
const LONG_ENOUGH_MS = 5 * 60_000;

/** Who is signed in. The access token lives here, in memory, and nowhere else. */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly authApi = inject(AuthApi);
  private readonly usersApi = inject(UsersApi);
  private readonly storage = inject(DeviceStorage);
  private readonly tabs = inject(SessionTabs);
  private readonly appRestart = inject(AppRestart);

  private readonly state = signal<State>({ status: 'restoring' });
  private sittingEnd = new AbortController();
  private renewal?: {
    readonly sitting: AbortSignal;
    readonly token: Promise<string | undefined>;
  };
  private settle!: () => void;
  /**
   * What this tab has found or left on the device to say that someone is signed in. Someone else may have put
   * their own in its place since, and that one is not for this tab to remove.
   */
  private mark: string | null = null;

  readonly status = computed(() => this.state().status);
  readonly user = computed(() => {
    const state = this.state();
    return state.status === 'authenticated' ? state.user : undefined;
  });
  readonly shop = computed(() => this.user()?.shop);
  readonly isOwner = computed(() => this.user()?.role === 'OWNER');
  /** Owners and mechanics may add and change records. */
  readonly canEdit = computed(() => this.isOwner() || this.user()?.role === 'MECHANIC');

  /** Set while restoring, when the server could not be reached. The user may still be signed in. */
  readonly restoreProblem = computed(() => {
    const state = this.state();
    return state.status === 'restoring' ? state.problem : undefined;
  });
  /** Set after a session is over, but not for someone who has yet to sign in. */
  readonly endReason = computed(() => {
    const state = this.state();
    return state.status === 'anonymous' ? state.reason : undefined;
  });

  /** Set after the shop was closed, here or in another tab: until then it can be opened again. */
  readonly erasedAfter = computed(() => {
    const state = this.state();
    return state.status === 'anonymous' ? state.erasedAfter : undefined;
  });

  /** Resolves once it is known whether someone is signed in. */
  readonly settled = new Promise<void>((resolve) => (this.settle = resolve));

  constructor() {
    this.tabs.messages.pipe(takeUntilDestroyed()).subscribe((message) => {
      if (this.status() === 'anonymous') {
        return;
      }
      if (message.type === 'renewed') {
        this.adopt(message.session, message.expiresAt);
      } else if (message.sessionId === this.sessionId) {
        this.close(message.reason, message.erasedAfter);
      }
    });
  }

  /**
   * Lasts while the same person is signed in, and is aborted when that ends. Whatever is asked for belongs
   * to it, so that nothing is sent, repeated or answered for whoever comes next. It stays aborted once
   * someone else has signed in from another tab: this page can still be used until the new one arrives.
   */
  get sitting(): AbortSignal {
    return this.sittingEnd.signal;
  }

  get accessToken(): string | undefined {
    const state = this.state();
    return state.status === 'authenticated' ? state.accessToken : undefined;
  }

  private get sessionId(): string | undefined {
    const state = this.state();
    return state.status === 'authenticated' ? state.sessionId : undefined;
  }

  /** Leaves whoever is signed in alone, for a page that has nothing to do with them. */
  stayOut(): void {
    this.change({ status: 'anonymous' });
  }

  /** Picks up the session of an earlier visit. A visitor without one causes no failing request. */
  async restore(): Promise<void> {
    this.mark = this.storage.read('session');
    if (this.mark === null) {
      this.change({ status: 'anonymous' });
      return;
    }
    this.change({ status: 'restoring' });
    try {
      await this.renew(undefined);
    } catch (error) {
      if (this.status() === 'restoring') {
        this.change({ status: 'restoring', problem: toProblem(error) });
      }
    }
  }

  async signIn(credentials: LoginRequest): Promise<void> {
    await this.tabs.exclusively(async () => {
      this.adoptAndTell(await firstValueFrom(this.authApi.login(credentials)));
    });
  }

  /** Fails when the server cannot be reached, because the session would still be alive there. */
  async signOut(): Promise<void> {
    const { sitting } = this;
    const over = () => sitting.aborted;
    await this.tabs.exclusively(async () => {
      if (over()) {
        return;
      }
      // Someone else may have signed in from another tab while this one waited, and the lock can be granted
      // before the message about them arrives. The API then leaves them alone, because of the id. An API from
      // before the ids gave none, and staying signed in would be worse than leaving without it.
      const { sessionId } = this;
      await firstValueFrom(this.authApi.logout(sessionId));
      if (!over()) {
        this.closeAndTell('signed-out', sessionId);
      }
    });
  }

  /**
   * Returns a working access token in place of `stale`. All requests of a sitting share one refresh, and so
   * do all tabs: whoever waited for the lock finds the token that another tab has announced meanwhile.
   * There is none if the sitting has ended by then.
   */
  renew(stale: string | undefined): Promise<string | undefined> {
    const current = this.accessToken;
    if (current !== undefined && current !== stale) {
      return Promise.resolve(current);
    }
    const { sitting } = this;
    // One that was started for someone else would end without a token, and sign this person out.
    if (this.renewal?.sitting !== sitting) {
      const renewal = {
        sitting,
        token: this.tabs
          .exclusively(() => this.refresh(stale, sitting))
          .finally(() => {
            if (this.renewal === renewal) {
              this.renewal = undefined;
            }
          }),
      };
      this.renewal = renewal;
    }
    return this.renewal.token;
  }

  /** Call it before something that takes long to send. It fails like any request if there is no signal. */
  async freshen(): Promise<void> {
    const state = this.state();
    if (state.status !== 'authenticated' || state.expiresAt - Date.now() > LONG_ENOUGH_MS) {
      return;
    }
    await this.renew(state.accessToken);
  }

  /** The server no longer accepts this user, although a refresh just succeeded. */
  end(): void {
    this.closeAndTell('ended', this.sessionId);
  }

  /** The shop was closed, which has ended the sessions of everyone in it. */
  endWithShop(erasedAfter: string): void {
    this.closeAndTell('shop-closed', this.sessionId, erasedAfter);
  }

  /** Role, name and shop may change while someone is signed in. */
  async reloadUser(): Promise<void> {
    const user = await firstValueFrom(this.usersApi.me());
    this.state.update((state) => (state.status === 'authenticated' ? { ...state, user } : state));
  }

  private async refresh(
    stale: string | undefined,
    sitting: AbortSignal,
  ): Promise<string | undefined> {
    if (sitting.aborted) {
      return undefined;
    }
    const current = this.accessToken;
    if (current !== undefined && current !== stale) {
      return current;
    }
    try {
      const session = await firstValueFrom(
        this.authApi.refresh().pipe(
          // The answer may have been lost after the server rotated the token. The API accepts the same
          // token again for 30 seconds, so one retry saves the session.
          retry({
            count: 1,
            delay: (error: unknown) =>
              isConnectionProblem(toProblem(error))
                ? timer(RETRY_DELAY_MS)
                : throwError(() => error),
          }),
          // A late answer would bring this person back, and a late refusal would sign out the next one.
          takeUntil(fromEvent(sitting, 'abort')),
        ),
        { defaultValue: undefined },
      );
      if (session !== undefined) {
        this.adoptAndTell(session);
      }
      return session?.accessToken;
    } catch (error) {
      if (toProblem(error).code === 'SESSION_ENDED') {
        this.end();
      }
      throw error;
    }
  }

  private adoptAndTell(session: SessionResponse): void {
    const expiresAt = Date.now() + session.expiresInSeconds * 1000;
    this.adopt(session, expiresAt);
    this.tabs.tell({ type: 'renewed', session, expiresAt });
  }

  private adopt({ sessionId, accessToken, user }: SessionResponse, expiresAt: number): void {
    const previous = this.user();
    this.storage.write('session', sessionId);
    this.mark = this.storage.read('session');
    if (previous === undefined || previous.id === user.id) {
      this.change({ status: 'authenticated', sessionId, accessToken, expiresAt, user });
    } else {
      this.sittingEnd.abort();
      // The address says what the last person was looking at.
      this.appRestart.at('/vehicles', { replaceUrl: true });
    }
  }

  private closeAndTell(
    reason: EndReason,
    sessionId: string | undefined,
    erasedAfter?: string,
  ): void {
    this.close(reason, erasedAfter);
    this.tabs.tell({ type: 'closed', reason, sessionId, erasedAfter });
  }

  private close(reason: EndReason, erasedAfter?: string): void {
    if (this.storage.read('session') === this.mark) {
      this.storage.remove('session');
    }
    this.change({ status: 'anonymous', reason, erasedAfter });
  }

  private change(state: State): void {
    const goesOn = state.status === this.status();
    this.state.set(state);
    if (!goesOn) {
      this.sittingEnd.abort();
      this.sittingEnd = new AbortController();
    }
    if (state.status !== 'restoring') {
      this.settle();
    }
  }
}
