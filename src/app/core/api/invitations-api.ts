import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import { Invitation, InvitationPage, InviteUserRequest } from './models';

@Injectable({ providedIn: 'root' })
export class InvitationsApi {
  private readonly http = inject(HttpClient);

  /** All of them at once. One page holds more than a small shop ever has open. */
  list(): Observable<InvitationPage> {
    const params = queryParams({ page: 0, size: 100 });
    return this.http.get<InvitationPage>(apiUrl('/invitations'), { params });
  }

  /** Inviting an address again replaces its invitation and sends a new link. */
  invite(body: InviteUserRequest): Observable<Invitation> {
    return this.http.post<Invitation>(apiUrl('/invitations'), body);
  }

  withdraw(id: string): Observable<void> {
    return this.http.delete<void>(apiUrl('/invitations', id));
  }
}
