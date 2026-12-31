import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import { CustomerMessagePage, LinkRequest, MessageLink, MessageQuery } from './models';

/** What customers were told, and the link with which they stop it. */
@Injectable({ providedIn: 'root' })
export class MessagesApi {
  private readonly http = inject(HttpClient);

  /** Newest first. */
  list(query: MessageQuery): Observable<CustomerMessagePage> {
    return this.http.get<CustomerMessagePage>(apiUrl('/messages'), { params: queryParams(query) });
  }

  /** Whose messages a link stops. Changes nothing. */
  lookUp(token: string): Observable<MessageLink> {
    return this.http.post<MessageLink>(apiUrl('/messages/link/lookup'), {
      token,
    } satisfies LinkRequest);
  }

  /** Stops all messages of that shop. Doing it again changes nothing. */
  stop(token: string): Observable<void> {
    return this.http.post<void>(apiUrl('/messages/link/stop'), { token } satisfies LinkRequest);
  }
}
