import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import { ApiLanguage, SharedReport, WorkExportQuery } from './models';

/** A long history over a slow line. */
const DOWNLOAD_TIMEOUT_MS = 120_000;
const AS_FILE = { responseType: 'blob', timeout: DOWNLOAD_TIMEOUT_MS } as const;

/** What people take out of the app. A link in the page could not send the access token, so these are requests. */
@Injectable({ providedIn: 'root' })
export class DocumentsApi {
  private readonly http = inject(HttpClient);

  /** For the customer, so in the language that the shop has chosen for its reports. */
  vehicleReport(id: string): Observable<Blob> {
    return this.http.get(`${apiUrl('/vehicles', id)}/report.pdf`, AS_FILE);
  }

  serviceRecordReport(id: string): Observable<Blob> {
    return this.http.get(`${apiUrl('/service-records', id)}/report.pdf`, AS_FILE);
  }

  /** Everything about one customer. Kept as the file that the API has written, and never read here. */
  customerData(id: string): Observable<Blob> {
    return this.http.get(`${apiUrl('/customers', id)}/export`, AS_FILE);
  }

  customers(language: ApiLanguage): Observable<Blob> {
    return this.export('customers', { language });
  }

  vehicles(language: ApiLanguage): Observable<Blob> {
    return this.export('vehicles', { language });
  }

  serviceRecords(query: WorkExportQuery): Observable<Blob> {
    return this.export('service-records', query);
  }

  /** For anyone who has the token of a share link. It goes in the body, because addresses are written down. */
  sharedReport(token: string): Observable<SharedReport> {
    return this.http.post<SharedReport>(apiUrl('/share/report'), { token });
  }

  sharedReportFile(token: string, language: ApiLanguage): Observable<Blob> {
    return this.http.post(
      apiUrl('/share/report.pdf'),
      { token },
      { ...AS_FILE, params: queryParams({ language }) },
    );
  }

  private export(what: string, query: WorkExportQuery): Observable<Blob> {
    return this.http.get(apiUrl(`/exports/${what}.csv`), {
      ...AS_FILE,
      params: queryParams(query),
    });
  }
}
