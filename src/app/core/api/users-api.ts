import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import {
  ChangePasswordRequest,
  CreateUserRequest,
  CurrentUser,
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

  changePassword(body: ChangePasswordRequest): Observable<void> {
    return this.http.put<void>(apiUrl('/users/me/password'), body);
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

  create(body: CreateUserRequest): Observable<User> {
    return this.http.post<User>(apiUrl('/users'), body);
  }

  update(id: string, body: UpdateUserRequest): Observable<User> {
    return this.http.put<User>(apiUrl('/users', id), body);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(apiUrl('/users', id));
  }
}
