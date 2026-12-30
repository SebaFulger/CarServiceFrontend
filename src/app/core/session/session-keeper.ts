import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { LoginRequest, SessionResponse } from '../api/models';
import { CookieSession } from './cookie-session';

/**
 * How this device proves later on who has signed in: with a cookie in a browser, and with a token from the vault of a
 * phone in the app (ADR 0002). What everybody can see of a session is in `Session`.
 */
@Injectable({ providedIn: 'root', useFactory: () => inject(CookieSession) })
export abstract class SessionKeeper {
  /** Whether someone may still be signed in here from an earlier visit. */
  abstract known(): Promise<boolean>;
  abstract login(body: LoginRequest): Observable<SessionResponse>;
  abstract refresh(): Observable<SessionResponse>;
  /** With an id, it leaves a session alone that someone else has opened here since. */
  abstract logout(sessionId: string | undefined): Observable<void>;
  /** This page has this session now. In a browser another tab may have opened it. */
  abstract adopted(sessionId: string): void;
  /** The session is over here, whatever the reason. Never fails. */
  abstract forget(): void | Promise<void>;
}
