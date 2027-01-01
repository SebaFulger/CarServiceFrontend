import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { StorageError, StorageErrorType } from '@aparajita/capacitor-secure-storage';
import { concatMap, defer, firstValueFrom, Observable, Subject, switchMap, throwError } from 'rxjs';
import { apiUrl } from '../core/api/api-url';
import { LoginRequest, SessionResponse } from '../core/api/models';
import { passesByItself, toProblem } from '../core/api/problem';
import { components } from '../core/api/schema';
import { Remembered, SessionKeeper } from '../core/session/session-keeper';
import { Folders } from './folders';
import { PhoneCopy } from './phone-copy';
import { PhoneOutbox } from './phone-outbox';
import { Vault } from './vault';

type MobileSession = components['schemas']['MobileSession'];

/** One person at a time is signed in on a phone, and the contract gives their session no name. */
const SESSION_ID = 'phone';

/** What the server says too when there is nothing left to go on with. */
const ENDED = new HttpErrorResponse({
  status: 401,
  error: { code: 'SESSION_ENDED', fieldErrors: [] },
});

/** Keeps the refresh token in the vault and sends it in the body (ADR 0002, ADR 0016). */
@Injectable({ providedIn: 'root' })
export class PhoneSession extends SessionKeeper {
  private readonly http = inject(HttpClient);
  private readonly vault = inject(Vault);
  private readonly folders = inject(Folders);
  private readonly copy = inject(PhoneCopy);
  private readonly outbox = inject(PhoneOutbox);
  private readonly arrivals = new Subject<string>();
  private farewells: Promise<void> = Promise.resolve();
  /** The server is just being asked to delete the account of whoever is signed in. */
  private isDeleting = false;

  /** The id of whoever has just signed in with a password. */
  readonly signedIn = this.arrivals.asObservable();

  async known(): Promise<boolean> {
    try {
      return (await this.vault.read('session')) !== null;
    } catch {
      // The refresh fails for the same reason then, and the page says so. Nobody is signed out by a hiccup.
      return true;
    }
  }

  login(body: LoginRequest): Observable<SessionResponse> {
    return this.http.post<MobileSession>(apiUrl('/auth/mobile/login'), body).pipe(
      concatMap(async (session) => {
        // The account is there, whatever was asked before.
        await this.dropDeletion();
        const kept = await this.keep(session);
        this.arrivals.next(session.user.id);
        return kept;
      }),
    );
  }

  /**
   * Tries once. If the answer gets lost, the old token goes on working until the new one is used (ADR 0016), so the next
   * request asks again.
   */
  refresh(): Observable<SessionResponse> {
    return defer(() => this.token()).pipe(
      switchMap((refreshToken) =>
        refreshToken === undefined
          ? throwError(() => ENDED)
          : this.http.post<MobileSession>(apiUrl('/auth/mobile/refresh'), { refreshToken }),
      ),
      concatMap(async (session) => {
        const kept = await this.keep(session);
        // The account is still there, so an earlier wish to delete it came to nothing. One that is on its way has not.
        if (!this.isDeleting) {
          await this.dropDeletion().catch(() => undefined);
        }
        return kept;
      }),
    );
  }

  /**
   * Works without a signal. The token stays for one purpose: ending the session as soon as the server can be reached,
   * which may be at the next start.
   */
  logout(): Observable<void> {
    return defer(async () => {
      const session = await this.vault.read('session');
      if (session !== null) {
        await this.leaveWith(session.token);
        await this.vault.remove(`lock.${session.userId}`);
        await this.vault.remove(`push.${session.userId}`);
        this.outbox.close();
        await this.copy.forget();
        await this.folders.delete(session.userId);
      }
      void this.sayGoodbye();
    });
  }

  /** The same person comes back with the password. What is kept for them on the phone stays. */
  async askForPassword(): Promise<void> {
    const session = await this.vault.read('session');
    if (session !== null) {
      await this.leaveWith(session.token);
    }
    void this.sayGoodbye();
  }

  /** Nothing to note: the token was stored when it arrived. */
  adopted(): void {
    return;
  }

  /**
   * The copy goes at once, whoever has ended the session. What was not sent stays for the same person, unless they have
   * signed out: then `logout` has deleted everything.
   */
  async forget(): Promise<void> {
    this.isDeleting = false;
    const deleted = await this.whoWasDeleted().catch(() => undefined);
    await this.vault.remove('session').catch(() => undefined);
    await this.copy.forget().catch(() => undefined);
    if (deleted !== undefined) {
      await this.forgetEverythingOf(deleted);
    }
  }

  /** Call it before the server is asked to delete the account of whoever is signed in. */
  async noteDeletion(): Promise<void> {
    this.isDeleting = true;
    const session = await this.vault.read('session');
    if (session !== null) {
      await this.vault.write('deleting', session.userId);
    }
  }

  /** The server has answered, or nobody waits for it any more. */
  deletionIsOver(): void {
    this.isDeleting = false;
  }

  /** The server has said that the account is still there. */
  async dropDeletion(): Promise<void> {
    await this.vault.remove('deleting');
  }

  /**
   * The answer to a deletion can get lost, and then the server only says that the session is over. The person wanted
   * nothing of theirs to stay, so nothing does, even if the session has ended for another reason.
   */
  private async whoWasDeleted(): Promise<string | undefined> {
    const session = await this.vault.read('session');
    const userId = await this.vault.read('deleting');
    return userId !== null && userId === session?.userId ? userId : undefined;
  }

  /** Whoever has deleted their account leaves nothing on the phone, not even what was never sent. */
  private async forgetEverythingOf(userId: string): Promise<void> {
    await this.vault.remove(`lock.${userId}`);
    await this.vault.remove(`push.${userId}`);
    await this.vault.remove('deleting');
    await this.folders.delete(userId);
  }

  async remembered(): Promise<Remembered | undefined> {
    try {
      const session = await this.vault.read('session');
      const user = session === null ? undefined : await this.copy.remember(session.userId);
      return user && { sessionId: SESSION_ID, user };
    } catch {
      return undefined;
    }
  }

  /** Ends the sessions that could not be ended when their owners left. */
  sayGoodbye(): Promise<void> {
    this.farewells = this.farewells
      .then(async () => {
        for (const refreshToken of (await this.vault.read('leaving')) ?? []) {
          if (!(await this.end(refreshToken))) {
            return;
          }
          const left = (await this.vault.read('leaving')) ?? [];
          await this.vault.write(
            'leaving',
            left.filter((token) => token !== refreshToken),
          );
        }
      })
      // The next start tries again.
      .catch(() => undefined);
    return this.farewells;
  }

  /** Returns false if the server could not say anything about it. */
  private async end(refreshToken: string): Promise<boolean> {
    try {
      await firstValueFrom(this.http.post<void>(apiUrl('/auth/mobile/logout'), { refreshToken }));
      return true;
    } catch (error) {
      return !passesByItself(toProblem(error));
    }
  }

  private async leaveWith(token: string): Promise<void> {
    const leaving = (await this.vault.read('leaving')) ?? [];
    await this.vault.write('leaving', [...leaving, token]);
    await this.vault.remove('session');
  }

  private async token(): Promise<string | undefined> {
    try {
      return (await this.vault.read('session'))?.token;
    } catch (error) {
      // Its key may be gone for good, as after a repair of the phone. Then only the password helps.
      if (error instanceof StorageError && error.code === StorageErrorType.invalidData) {
        return undefined;
      }
      throw error;
    }
  }

  /** The new token is stored before anyone uses it. If that fails, the old one still works (ADR 0016). */
  private async keep(session: MobileSession): Promise<SessionResponse> {
    const { refreshToken, accessToken, expiresInSeconds, user } = session;
    await this.vault.write('session', { token: refreshToken, userId: user.id });
    return { sessionId: SESSION_ID, accessToken, expiresInSeconds, user };
  }
}
