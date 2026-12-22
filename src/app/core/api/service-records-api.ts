import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import {
  CreateServiceRecordRequest,
  ServiceRecord,
  ServiceRecordPage,
  ServiceRecordQuery,
  UpdateServiceRecordRequest,
} from './models';

@Injectable({ providedIn: 'root' })
export class ServiceRecordsApi {
  private readonly http = inject(HttpClient);

  list(query: ServiceRecordQuery): Observable<ServiceRecordPage> {
    return this.http.get<ServiceRecordPage>(apiUrl('/service-records'), {
      params: queryParams(query),
    });
  }

  get(id: string): Observable<ServiceRecord> {
    return this.http.get<ServiceRecord>(apiUrl('/service-records', id));
  }

  create(body: CreateServiceRecordRequest): Observable<ServiceRecord> {
    return this.http.post<ServiceRecord>(apiUrl('/service-records'), body);
  }

  update(id: string, body: UpdateServiceRecordRequest): Observable<ServiceRecord> {
    return this.http.put<ServiceRecord>(apiUrl('/service-records', id), body);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(apiUrl('/service-records', id));
  }
}
