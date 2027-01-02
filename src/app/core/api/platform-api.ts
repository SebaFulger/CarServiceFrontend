import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import { ApiLanguage, Features, LegalDocument, LegalDocumentKind } from './models';

/** What anyone may know about the server, signed in or not. */
@Injectable({ providedIn: 'root' })
export class PlatformApi {
  private readonly http = inject(HttpClient);

  features(): Observable<Features> {
    return this.http.get<Features>(apiUrl('/features'));
  }

  legalDocument(document: LegalDocumentKind, language: ApiLanguage): Observable<LegalDocument> {
    return this.http.get<LegalDocument>(apiUrl('/legal', document), {
      params: queryParams({ language }),
    });
  }
}
