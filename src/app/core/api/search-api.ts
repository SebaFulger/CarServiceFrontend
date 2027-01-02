import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import { SearchResults } from './models';

@Injectable({ providedIn: 'root' })
export class SearchApi {
  private readonly http = inject(HttpClient);

  /** At most five customers, vehicles and jobs each. */
  find(q: string): Observable<SearchResults> {
    return this.http.get<SearchResults>(apiUrl('/search'), { params: queryParams({ q }) });
  }
}
