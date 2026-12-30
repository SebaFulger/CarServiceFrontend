import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl } from './api-url';
import {
  AcceptInvitationRequest,
  ConfirmEmailChangeRequest,
  ConfirmRegistrationRequest,
  EmailChangePreview,
  InvitationPreview,
  LinkRequest,
  PasswordResetRequest,
  RegisterRequest,
  RegistrationPreview,
  ResetPasswordRequest,
} from './models';

/** Accounts and links from emails, the same in a browser and in the app. How a session is kept is in `SessionKeeper`. */
@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);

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
}
