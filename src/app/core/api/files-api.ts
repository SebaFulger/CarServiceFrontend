import { HttpClient, HttpEvent } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import { Attachment, AttachmentPage, AttachmentQuery, NewAttachment, Shop } from './models';
import { onlyOnce } from './request-key';

/** The largest file that is taken: 10 MB on a slow line. A line that stands still is given up long before. */
const UPLOAD_TIMEOUT_MS = 600_000;

/** Photos and documents. The body of an upload is the file itself, and its type says what it is. */
@Injectable({ providedIn: 'root' })
export class FilesApi {
  private readonly http = inject(HttpClient);

  /** Every answer has new addresses in the storage. They work for five minutes. */
  list(query: AttachmentQuery): Observable<AttachmentPage> {
    return this.http.get<AttachmentPage>(apiUrl('/attachments'), { params: queryParams(query) });
  }

  add(attachment: NewAttachment, file: Blob, key: string): Observable<HttpEvent<Attachment>> {
    return this.http.post<Attachment>(apiUrl('/uploads/attachments'), file, {
      ...WITH_PROGRESS,
      params: queryParams(attachment),
      headers: onlyOnce(key),
    });
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(apiUrl('/attachments', id));
  }

  replaceLogo(file: Blob): Observable<HttpEvent<Shop>> {
    return this.http.put<Shop>(apiUrl('/uploads/logo'), file, WITH_PROGRESS);
  }

  deleteLogo(): Observable<void> {
    return this.http.delete<void>(apiUrl('/shop/logo'));
  }
}

const WITH_PROGRESS = {
  observe: 'events',
  reportProgress: true,
  timeout: UPLOAD_TIMEOUT_MS,
} as const;
