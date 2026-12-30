import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl, queryParams } from './api-url';
import {
  CreateCustomerRequest,
  Customer,
  CustomerErasure,
  CustomerPage,
  CustomerQuery,
  EraseCustomerRequest,
  UpdateCustomerRequest,
} from './models';
import { onlyOnce } from './request-key';

/** All the vehicles, work and files of a company can take a while. */
const ERASURE_TIMEOUT_MS = 60_000;

@Injectable({ providedIn: 'root' })
export class CustomersApi {
  private readonly http = inject(HttpClient);

  list(query: CustomerQuery): Observable<CustomerPage> {
    return this.http.get<CustomerPage>(apiUrl('/customers'), { params: queryParams(query) });
  }

  get(id: string): Observable<Customer> {
    return this.http.get<Customer>(apiUrl('/customers', id));
  }

  create(body: CreateCustomerRequest, key: string): Observable<Customer> {
    return this.http.post<Customer>(apiUrl('/customers'), body, { headers: onlyOnce(key) });
  }

  update(id: string, body: UpdateCustomerRequest): Observable<Customer> {
    return this.http.put<Customer>(apiUrl('/customers', id), body);
  }

  archive(id: string): Observable<Customer> {
    return this.http.post<Customer>(`${apiUrl('/customers', id)}/archive`, null);
  }

  restore(id: string): Observable<Customer> {
    return this.http.post<Customer>(`${apiUrl('/customers', id)}/restore`, null);
  }

  /** How much `erase` would take with it. */
  erasure(id: string): Observable<CustomerErasure> {
    return this.http.get<CustomerErasure>(`${apiUrl('/customers', id)}/erasure`);
  }

  /** Deletes the customer, their vehicles and all work on those for good. */
  erase(id: string, body: EraseCustomerRequest): Observable<void> {
    return this.http.post<void>(`${apiUrl('/customers', id)}/erasure`, body, {
      timeout: ERASURE_TIMEOUT_MS,
    });
  }
}
