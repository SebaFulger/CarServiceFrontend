import { HttpClient, HttpXsrfTokenExtractor } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, Observable, of, switchMap, throwError } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import {
  AcceptInvitationRequest,
  ConfirmEmailChangeRequest,
  ConfirmRegistrationRequest,
  EmailChangePreview,
  InvitationPreview,
  LinkRequest,
  LoginRequest,
  PasswordResetRequest,
  RegisterRequest,
  RegistrationPreview,
  ResetPasswordRequest,
  SessionResponse,
} from './models';
import { toProblem } from './problem';

@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);
  private readonly csrfToken = inject(HttpXsrfTokenExtractor);

  /** Sends an email, whether or not the address has an account. Nothing is created yet. */
  register(body: RegisterRequest): Observable<void> {
    return this.http.post<void>(apiUrl('/auth/register'), body);
  }

  lookUpRegistration(body: LinkRequest): Observable<RegistrationPreview> {
    return this.http.post<RegistrationPreview>(apiUrl('/auth/register/lookup'), body);
  }

  confirmRegistration(body: ConfirmRegistrationRequest): Observable<void> {
    return this.http.post<void>(apiUrl('/auth/register/confirm'), body);
  }

  /** Does not say whether the address has an account. */
  requestPasswordReset(body: PasswordResetRequest): Observable<void> {
    return this.http.post<void>(apiUrl('/auth/password-reset'), body);
  }

  resetPassword(body: ResetPasswordRequest): Observable<void> {
    return this.http.post<void>(apiUrl('/auth/password-reset/confirm'), body);
  }

  lookUpEmailChange(body: LinkRequest): Observable<EmailChangePreview> {
    return this.http.post<EmailChangePreview>(apiUrl('/auth/email-change/lookup'), body);
  }

  confirmEmailChange(body: ConfirmEmailChangeRequest): Observable<void> {
    return this.http.post<void>(apiUrl('/auth/email-change/confirm'), body);
  }

  lookUpInvitation(body: LinkRequest): Observable<InvitationPreview> {
    return this.http.post<InvitationPreview>(apiUrl('/auth/invitations/lookup'), body);
  }

  acceptInvitation(body: AcceptInvitationRequest): Observable<void> {
    return this.http.post<void>(apiUrl('/auth/invitations/accept'), body);
  }

  login(body: LoginRequest): Observable<SessionResponse> {
    return this.http.post<SessionResponse>(apiUrl('/auth/login'), body);
  }

  refresh(): Observable<SessionResponse> {
    return this.withCsrfCookie(() =>
      this.http.post<SessionResponse>(apiUrl('/auth/refresh'), undefined),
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
