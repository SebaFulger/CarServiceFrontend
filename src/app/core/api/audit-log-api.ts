import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import { AuditEntryPage, AuditQuery } from './models';

@Injectable({ providedIn: 'root' })
export class AuditLogApi {
  private readonly http = inject(HttpClient);

  list(query: AuditQuery): Observable<AuditEntryPage> {
    return this.http.get<AuditEntryPage>(apiUrl('/audit-log'), { params: queryParams(query) });
  }
}
