import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import {
  ChangeEmailRequest,
  ChangePasswordRequest,
  CurrentUser,
  DeleteOwnAccountRequest,
  UpdateCurrentUserRequest,
  UpdateUserRequest,
  User,
  UserPage,
  UserQuery,
} from './models';

@Injectable({ providedIn: 'root' })
export class UsersApi {
  private readonly http = inject(HttpClient);

  me(): Observable<CurrentUser> {
    return this.http.get<CurrentUser>(apiUrl('/users/me'));
  }

  updateMe(body: UpdateCurrentUserRequest): Observable<CurrentUser> {
    return this.http.put<CurrentUser>(apiUrl('/users/me'), body);
  }

  /** Sends an email to the new address, whether or not it has an account. Nothing changes until then. */
  requestEmailChange(body: ChangeEmailRequest): Observable<void> {
    return this.http.post<void>(apiUrl('/users/me/email-change'), body);
  }

  changePassword(body: ChangePasswordRequest): Observable<void> {
    return this.http.put<void>(apiUrl('/users/me/password'), body);
  }

  /** Deletes the account of whoever is signed in, for good. */
  deleteMe(body: DeleteOwnAccountRequest): Observable<void> {
    return this.http.post<void>(apiUrl('/users/me/deletion'), body);
  }

  list(query: UserQuery): Observable<UserPage> {
    return this.http.get<UserPage>(apiUrl('/users'), { params: queryParams(query) });
  }

  /** Everyone at once, for a menu. One page holds more people than a small shop ever has. */
  wholeTeam(): Observable<UserPage> {
    return this.list({ sort: 'FULL_NAME', direction: 'ASC', page: 0, size: 100 });
  }

  get(id: string): Observable<User> {
    return this.http.get<User>(apiUrl('/users', id));
  }

  update(id: string, body: UpdateUserRequest): Observable<User> {
    return this.http.put<User>(apiUrl('/users', id), body);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(apiUrl('/users', id));
  }
}
