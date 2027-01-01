import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl } from './api-url';
import { Maintenance, MaintenancePlan, SetMaintenanceRequest } from './models';

/** Which work a vehicle needs again, and when. */
@Injectable({ providedIn: 'root' })
export class MaintenanceApi {
  private readonly http = inject(HttpClient);

  /** The first due first. */
  list(vehicleId: string): Observable<MaintenancePlan> {
    return this.http.get<MaintenancePlan>(`${apiUrl('/vehicles', vehicleId)}/maintenance`);
  }

  /** What is left out of the body is cleared, also an interval of the vehicle and what was done elsewhere. */
  set(
    vehicleId: string,
    jobTemplateId: string,
    body: SetMaintenanceRequest,
  ): Observable<Maintenance> {
    return this.http.put<Maintenance>(this.url(vehicleId, jobTemplateId), body);
  }

  delete(vehicleId: string, jobTemplateId: string): Observable<void> {
    return this.http.delete<void>(this.url(vehicleId, jobTemplateId));
  }

  private url(vehicleId: string, jobTemplateId: string): string {
    return `${apiUrl('/vehicles', vehicleId)}/maintenance/${encodeURIComponent(jobTemplateId)}`;
  }
}
