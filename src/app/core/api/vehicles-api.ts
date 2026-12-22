import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import {
  CreateVehicleRequest,
  UpdateVehicleRequest,
  Vehicle,
  VehiclePage,
  VehicleQuery,
} from './models';

@Injectable({ providedIn: 'root' })
export class VehiclesApi {
  private readonly http = inject(HttpClient);

  list(query: VehicleQuery): Observable<VehiclePage> {
    return this.http.get<VehiclePage>(apiUrl('/vehicles'), { params: queryParams(query) });
  }

  get(id: string): Observable<Vehicle> {
    return this.http.get<Vehicle>(apiUrl('/vehicles', id));
  }

  create(body: CreateVehicleRequest): Observable<Vehicle> {
    return this.http.post<Vehicle>(apiUrl('/vehicles'), body);
  }

  update(id: string, body: UpdateVehicleRequest): Observable<Vehicle> {
    return this.http.put<Vehicle>(apiUrl('/vehicles', id), body);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(apiUrl('/vehicles', id));
  }
}
