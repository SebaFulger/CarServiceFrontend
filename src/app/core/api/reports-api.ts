import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import { Today, WorkReport, WorkReportQuery } from './models';

@Injectable({ providedIn: 'root' })
export class ReportsApi {
  private readonly http = inject(HttpClient);

  today(): Observable<Today> {
    return this.http.get<Today>(apiUrl('/today'));
  }

  /** Both days are included, and there may be at most 365 between them. */
  work(query: WorkReportQuery): Observable<WorkReport> {
    return this.http.get<WorkReport>(apiUrl('/reports/work'), { params: queryParams(query) });
  }
}
