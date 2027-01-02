import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { SHOWN } from '../device/outbox';
import { apiUrl, queryParams } from './api-url';
import {
  CreateServiceRecordRequest,
  ServiceRecord,
  ServiceRecordPage,
  ServiceRecordQuery,
  UpdateServiceRecordRequest,
} from './models';
import { onlyOnce } from './request-key';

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

  create(body: CreateServiceRecordRequest, key: string): Observable<ServiceRecord> {
    return this.http.post<ServiceRecord>(apiUrl('/service-records'), body, {
      headers: onlyOnce(key),
    });
  }

  /** @param shown The job as the person saw it when they began. */
  update(
    shown: ServiceRecord,
    body: UpdateServiceRecordRequest,
    key: string,
  ): Observable<ServiceRecord> {
    return this.http.put<ServiceRecord>(apiUrl('/service-records', shown.id), body, {
      context: new HttpContext().set(SHOWN, shown),
      headers: onlyOnce(key),
    });
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(apiUrl('/service-records', id));
  }
}
