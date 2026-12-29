import { HttpClient, HttpXsrfTokenExtractor } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, Observable, of, switchMap, throwError } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import { LoginRequest, RegisterRequest, Registration, SessionResponse } from './models';
import { toProblem } from './problem';

@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);
  private readonly csrfToken = inject(HttpXsrfTokenExtractor);

  register(body: RegisterRequest): Observable<Registration> {
    return this.http.post<Registration>(apiUrl('/auth/register'), body);
  }

  login(body: LoginRequest): Observable<SessionResponse> {
    return this.http.post<SessionResponse>(apiUrl('/auth/login'), body);
  }

  refresh(): Observable<SessionResponse> {
    return this.withCsrfCookie(() =>
      this.http.post<SessionResponse>(apiUrl('/auth/refresh'), undefined),
    );
  }

  /** Leaves the cookie alone if it belongs to another session by now. */
  logout(sessionId: string): Observable<void> {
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
    const issueCookie = this.http.get<void>(apiUrl('/auth/csrf'));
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
}
