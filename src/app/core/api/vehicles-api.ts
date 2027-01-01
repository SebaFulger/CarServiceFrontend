import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import {
  ChangeVehicleCustomerRequest,
  CreateVehicleRequest,
  UpdateVehicleRequest,
  Vehicle,
  VehiclePage,
  VehicleQuery,
  VinCheck,
} from './models';
import { onlyOnce } from './request-key';

@Injectable({ providedIn: 'root' })
export class VehiclesApi {
  private readonly http = inject(HttpClient);

  list(query: VehicleQuery): Observable<VehiclePage> {
    return this.http.get<VehiclePage>(apiUrl('/vehicles'), { params: queryParams(query) });
  }

  get(id: string): Observable<Vehicle> {
    return this.http.get<Vehicle>(apiUrl('/vehicles', id));
  }

  create(body: CreateVehicleRequest, key: string): Observable<Vehicle> {
    return this.http.post<Vehicle>(apiUrl('/vehicles'), body, { headers: onlyOnce(key) });
  }

  update(id: string, body: UpdateVehicleRequest): Observable<Vehicle> {
    return this.http.put<Vehicle>(apiUrl('/vehicles', id), body);
  }

  changeCustomer(id: string, body: ChangeVehicleCustomerRequest): Observable<Vehicle> {
    return this.http.put<Vehicle>(`${apiUrl('/vehicles', id)}/customer`, body);
  }

  /** In the body, because a VIN says which car it is and addresses are written down along the way. */
  checkVin(vin: string): Observable<VinCheck> {
    return this.http.post<VinCheck>(apiUrl('/vehicles/vin-check'), { vin });
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(apiUrl('/vehicles', id));
  }
}
