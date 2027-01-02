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

  /** Changes only this of an appointment. Whatever is left out of the request is cleared, so all of the rest goes along. */
  change(
    appointment: Appointment,
    changes: Partial<Omit<UpdateAppointmentRequest, 'version'>>,
  ): Observable<Appointment> {
    const { id, day, startTime, endTime, status, mechanic, vehicle, notes, version } = appointment;
    const { contactName, contactPhone } = appointment;
    return this.update(id, {
      day,
      startTime,
      endTime,
      status,
      mechanicId: mechanic?.id,
      vehicleId: vehicle?.id,
      contactName,
      contactPhone,
      notes,
      version,
      ...changes,
    });
  }

  createTimeOff(body: CreateTimeOffRequest, key: string): Observable<TimeOff> {
    return this.http.post<TimeOff>(apiUrl('/time-off'), body, { headers: onlyOnce(key) });
  }

  deleteTimeOff(id: string): Observable<void> {
    return this.http.delete<void>(apiUrl('/time-off', id));
  }
}
