import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import { DueVehiclePage, DueVehicleQuery } from './models';

@Injectable({ providedIn: 'root' })
export class RemindersApi {
  private readonly http = inject(HttpClient);

  /** Vehicles that need something soon, by the earliest day. */
  due(query: DueVehicleQuery): Observable<DueVehiclePage> {
    return this.http.get<DueVehiclePage>(apiUrl('/reminders'), { params: queryParams(query) });
  }
}
