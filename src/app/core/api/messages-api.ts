import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import {
  AppointmentOutlook,
  CustomerMessagePage,
  CustomerReach,
  LinkRequest,
  MessageExamples,
  MessageLink,
  MessageQuery,
  VehicleOutlook,
} from './models';

/**
 * What customers were told and will be, and the link with which they stop it. Only the server knows what it is going to
 * send, so nothing here works that out.
 */
@Injectable({ providedIn: 'root' })
export class MessagesApi {
  private readonly http = inject(HttpClient);

  /** Newest first. */
  list(query: MessageQuery): Observable<CustomerMessagePage> {
    return this.http.get<CustomerMessagePage>(apiUrl('/messages'), { params: queryParams(query) });
  }

  /** What the customer knows, and will hear. Changes as time goes by, without a change of the appointment. */
  ofAppointment(id: string): Observable<AppointmentOutlook> {
    return this.http.get<AppointmentOutlook>(
      apiUrl(`/appointments/${encodeURIComponent(id)}/outlook`),
    );
  }

  /** The same about the papers and the work of a vehicle. */
  ofVehicle(id: string): Observable<VehicleOutlook> {
    return this.http.get<VehicleOutlook>(apiUrl(`/vehicles/${encodeURIComponent(id)}/outlook`));
  }

  /** Whether any message reaches a customer. */
  reach(customerId: string): Observable<CustomerReach> {
    return this.http.get<CustomerReach>(
      apiUrl(`/customers/${encodeURIComponent(customerId)}/reach`),
    );
  }

  /** Every message that there is, as the customers of this shop get it. */
  examples(): Observable<MessageExamples> {
    return this.http.get<MessageExamples>(apiUrl('/shop/settings/messages'));
  }

  /** Whose messages a link stops. Changes nothing. */
  lookUp(token: string): Observable<MessageLink> {
    return this.http.post<MessageLink>(apiUrl('/messages/link/lookup'), {
      token,
    } satisfies LinkRequest);
  }

  /** Stops all messages of that shop. Doing it again changes nothing. */
  stop(token: string): Observable<void> {
    return this.http.post<void>(apiUrl('/messages/link/stop'), { token } satisfies LinkRequest);
  }
}
