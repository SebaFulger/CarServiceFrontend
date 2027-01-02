import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { CurrentUser, LoginRequest, SessionResponse } from '../api/models';
import { CookieSession } from './cookie-session';

/** Someone who may read what the phone keeps, although the server has not said so today. */
export interface Remembered {
  readonly sessionId: string;
  readonly user: CurrentUser;
}

/**
 * How this device proves later on who has signed in: with a cookie in a browser, and with a token from the vault of a
 * phone in the app (ADR 0002). What everybody can see of a session is in `Session`.
 */
@Injectable({ providedIn: 'root', useFactory: () => inject(CookieSession) })
export abstract class SessionKeeper {
  /** Whether someone may still be signed in here from an earlier visit. */
  abstract known(): Promise<boolean>;
  /** Who can go on at once, without waiting for the server. In a browser nobody can. */
  abstract remembered(): Promise<Remembered | undefined>;
  abstract login(body: LoginRequest): Observable<SessionResponse>;
  abstract refresh(): Observable<SessionResponse>;
  /** With an id, it leaves a session alone that someone else has opened here since. */
  abstract logout(sessionId: string | undefined): Observable<void>;
  /** This page has this session now. In a browser another tab may have opened it. */
  abstract adopted(sessionId: string): void;
  /** The session is over here, whatever the reason. Never fails. */
  abstract forget(): void | Promise<void>;
}
