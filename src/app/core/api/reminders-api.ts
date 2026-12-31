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

  /** The customer has heard of everything that `due` shows for this vehicle now. Noting it twice changes nothing. */
  noteCall(vehicleId: string): Observable<void> {
    return this.http.post<void>(callUrl(vehicleId), null);
  }

  /**
   * The same for a page that may be gone before the answer is here. The browser still delivers it then, but nothing of
   * ours can renew the session or try again.
   */
  async noteCallOnTheWayOut(vehicleId: string, accessToken: string): Promise<boolean> {
    try {
      const { ok } = await fetch(callUrl(vehicleId), {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        keepalive: true,
      });
      return ok;
    } catch {
      return false;
    }
  }
}

function callUrl(vehicleId: string): string {
  return `${apiUrl('/vehicles', vehicleId)}/told`;
}
