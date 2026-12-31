import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import {
  Appointment,
  Calendar,
  CalendarQuery,
  CreateAppointmentRequest,
  CreateTimeOffRequest,
  TimeOff,
  UpdateAppointmentRequest,
} from './models';
import { onlyOnce } from './request-key';

@Injectable({ providedIn: 'root' })
export class AppointmentsApi {
  private readonly http = inject(HttpClient);

  /** Both days are included. The appointments come by their start. */
  calendar(query: CalendarQuery): Observable<Calendar> {
    return this.http.get<Calendar>(apiUrl('/appointments'), { params: queryParams(query) });
  }

  get(id: string): Observable<Appointment> {
    return this.http.get<Appointment>(apiUrl('/appointments', id));
  }

  create(body: CreateAppointmentRequest, key: string): Observable<Appointment> {
    return this.http.post<Appointment>(apiUrl('/appointments'), body, { headers: onlyOnce(key) });
  }

  /** What is left out of the body is cleared. */
  update(id: string, body: UpdateAppointmentRequest): Observable<Appointment> {
    return this.http.put<Appointment>(apiUrl('/appointments', id), body);
  }

  createTimeOff(body: CreateTimeOffRequest): Observable<TimeOff> {
    return this.http.post<TimeOff>(apiUrl('/time-off'), body);
  }

  deleteTimeOff(id: string): Observable<void> {
    return this.http.delete<void>(apiUrl('/time-off', id));
  }
}
