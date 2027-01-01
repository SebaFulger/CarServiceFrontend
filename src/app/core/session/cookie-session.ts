import { HttpClient, HttpXsrfTokenExtractor } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, first, Observable, of, retry, switchMap, throwError, timer } from 'rxjs';
import { apiUrl, queryParams } from '../api/api-url';
import { LoginRequest, SessionResponse } from '../api/models';
import { isConnectionProblem, toProblem } from '../api/problem';
import { DeviceStorage } from '../storage/device-storage';
import type { Remembered, SessionKeeper } from './session-keeper';

const RETRY_DELAY_MS = 1000;
const LOOK_AGAIN_MS = 50;
const MOST_LOOKS = 20;

/** The browser keeps the refresh token in a cookie that no script can read, and sends it by itself. */
@Injectable({ providedIn: 'root' })
export class CookieSession implements SessionKeeper {
  private readonly http = inject(HttpClient);
  private readonly csrfToken = inject(HttpXsrfTokenExtractor);
  private readonly storage = inject(DeviceStorage);

  /**
   * What this tab has found or left on the device to say that someone is signed in. Someone else may have put
   * their own in its place since, and that one is not for this tab to remove.
   */
  private mark: string | null = null;

  /** A visitor without a session causes no failing request. */
  known(): Promise<boolean> {
    this.mark = this.storage.read('session');
    return Promise.resolve(this.mark !== null);
  }

  remembered(): Promise<Remembered | undefined> {
    return Promise.resolve(undefined);
  }

  adopted(sessionId: string): void {
    this.storage.write('session', sessionId);
    this.mark = this.storage.read('session');
  }

  forget(): void {
    if (this.storage.read('session') === this.mark) {
      this.storage.remove('session');
    }
  }

  login(body: LoginRequest): Observable<SessionResponse> {
    return this.http.post<SessionResponse>(apiUrl('/auth/login'), body);
  }

  refresh(): Observable<SessionResponse> {
    return this.withCsrfCookie(() =>
      this.http.post<SessionResponse>(apiUrl('/auth/refresh'), undefined),
    ).pipe(
      // The answer may have been lost after the server rotated the token. The API accepts the same
      // token again for 30 seconds, so one retry saves the session.
      retry({
        count: 1,
        delay: (error: unknown) =>
          isConnectionProblem(toProblem(error)) ? timer(RETRY_DELAY_MS) : throwError(() => error),
      }),
    );
  }

  /**
   * With an id, the cookie is left alone if it belongs to another session by now. Without one, whatever session it
   * belongs to ends.
   */
  logout(sessionId: string | undefined): Observable<void> {
    const params = queryParams({ sessionId });
    return this.withCsrfCookie(() =>
      this.http.post<void>(apiUrl('/auth/logout'), undefined, { params }),
    );
  }

  /**
   * Refresh and logout need a header that repeats the readable CSRF cookie. Angular copies it, but the
   * cookie is gone after a browser restart and can go stale, while the session cookie lives on.
   */
  private withCsrfCookie<T>(request: () => Observable<T>): Observable<T> {
    const issueCookie = this.http
      .get<void>(apiUrl('/auth/csrf'))
      .pipe(switchMap(() => this.cookieIsVisible()));
    const cookie = this.csrfToken.getToken() === null ? issueCookie : of(undefined);
    return cookie.pipe(
      switchMap(request),
      catchError((error: unknown) =>
        toProblem(error).code === 'CSRF_FAILED'
          ? issueCookie.pipe(switchMap(request))
          : throwError(() => error),
      ),
    );
  }

  /** Safari sends a new cookie at once, and shows it to the page some moments later. */
  private cookieIsVisible(): Observable<unknown> {
    const isVisible = () => this.csrfToken.getToken() !== null;
    return isVisible()
      ? of(undefined)
      : timer(LOOK_AGAIN_MS, LOOK_AGAIN_MS).pipe(
          first((looks) => isVisible() || looks + 1 >= MOST_LOOKS),
        );
  }
}
