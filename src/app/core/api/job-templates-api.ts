import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import {
  CreateJobTemplateRequest,
  JobTemplate,
  JobTemplatePage,
  JobTemplateQuery,
  UpdateJobTemplateRequest,
} from './models';

@Injectable({ providedIn: 'root' })
export class JobTemplatesApi {
  private readonly http = inject(HttpClient);

  /** By name. */
  list(query: JobTemplateQuery): Observable<JobTemplatePage> {
    return this.http.get<JobTemplatePage>(apiUrl('/job-templates'), {
      params: queryParams(query),
    });
  }

  /** All at once, for a menu. One page holds more than anyone would scroll through. */
  all(): Observable<JobTemplatePage> {
    return this.list({ page: 0, size: 100 });
  }

  get(id: string): Observable<JobTemplate> {
    return this.http.get<JobTemplate>(apiUrl('/job-templates', id));
  }

  create(body: CreateJobTemplateRequest): Observable<JobTemplate> {
    return this.http.post<JobTemplate>(apiUrl('/job-templates'), body);
  }

  update(id: string, body: UpdateJobTemplateRequest): Observable<JobTemplate> {
    return this.http.put<JobTemplate>(apiUrl('/job-templates', id), body);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(apiUrl('/job-templates', id));
  }
}
