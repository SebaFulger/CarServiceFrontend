import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom, fromEvent, takeUntil } from 'rxjs';
import { CurrentUser, LoginRequest, SessionResponse } from '../api/models';
import { Problem, toProblem } from '../api/problem';
import { UsersApi } from '../api/users-api';
import { AppRestart } from '../layout/app-restart';
import { FIRST_PAGE } from '../layout/first-page';
import { SessionKeeper } from './session-keeper';
import { EndReason, SessionTabs } from './session-tabs';

type State =
  | { readonly status: 'restoring'; readonly problem?: Problem }
  | {
      readonly status: 'authenticated';
      readonly sessionId: string;
      /** Left out as long as the server has not been reached. Then only what the phone keeps can be read. */
      readonly accessToken?: string;
      readonly expiresAt: number;
      readonly user: CurrentUser;
    }
  | {
      readonly status: 'anonymous';
      readonly reason?: EndReason;
      readonly erasedAfter?: string;
    };

/**
 * The API looks at the token again once a file has arrived in full, so it has to outlast the sending. Safari
 * reports a refusal on the way as a broken connection, and nobody could tell the two apart then.
 */
const LONG_ENOUGH_MS = 5 * 60_000;

/** Who is signed in. The access token lives here, in memory, and nowhere else. */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly keeper = inject(SessionKeeper);
  private readonly usersApi = inject(UsersApi);
  private readonly tabs = inject(SessionTabs);
  private readonly appRestart = inject(AppRestart);

  private readonly state = signal<State>({ status: 'restoring' });
  private sittingEnd = new AbortController();
  private renewal?: {
    readonly sitting: AbortSignal;
    readonly token: Promise<string | undefined>;
  };
  private settle!: () => void;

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

  /** Picks up the session of an earlier visit, if there is one. */
  async restore(): Promise<void> {
    this.change({ status: 'restoring' });
    const known = await this.keeper.known();
    const remembered = known ? await this.keeper.remembered() : undefined;
    if (this.status() !== 'restoring') {
      // Another tab has brought someone in the meantime.
      return;
    }
    if (!known) {
      this.change({ status: 'anonymous' });
      return;
    }
    if (remembered !== undefined) {
      this.change({ status: 'authenticated', ...remembered, expiresAt: 0 });
      // Without a signal the next request tries again.
      void this.renew(undefined).catch(() => undefined);
      return;
    }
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
      this.adoptAndTell(await firstValueFrom(this.keeper.login(credentials)));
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
      await firstValueFrom(this.keeper.logout(sessionId));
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

  /** The account of this person is deleted, and with it all their sessions. */
  endWithAccount(): void {
    this.closeAndTell('account-deleted', this.sessionId);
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
        this.keeper.refresh().pipe(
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
    this.keeper.adopted(sessionId);
    if (previous === undefined || previous.id === user.id) {
      this.change({ status: 'authenticated', sessionId, accessToken, expiresAt, user });
    } else {
      this.sittingEnd.abort();
      // The address says what the last person was looking at.
      this.appRestart.at(FIRST_PAGE, { replaceUrl: true });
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
    void this.keeper.forget();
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
