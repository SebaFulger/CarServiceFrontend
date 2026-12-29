import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import { CreateShareLinkRequest, NewShareLink, ShareLinkPage } from './models';

@Injectable({ providedIn: 'root' })
export class ShareLinksApi {
  private readonly http = inject(HttpClient);

  /** Those that still work. One page holds more than any vehicle has. */
  allOf(vehicleId: string): Observable<ShareLinkPage> {
    return this.http.get<ShareLinkPage>(apiUrl('/share-links'), {
      params: queryParams({ vehicleId, size: 100 }),
    });
  }

  /** Only this answer has the address of the link. */
  create(body: CreateShareLinkRequest): Observable<NewShareLink> {
    return this.http.post<NewShareLink>(apiUrl('/share-links'), body);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(apiUrl('/share-links', id));
  }
}
