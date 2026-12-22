import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl } from './api-url';
import { Shop, UpdateShopRequest } from './models';

@Injectable({ providedIn: 'root' })
export class ShopApi {
  private readonly http = inject(HttpClient);

  get(): Observable<Shop> {
    return this.http.get<Shop>(apiUrl('/shop'));
  }

  update(body: UpdateShopRequest): Observable<Shop> {
    return this.http.put<Shop>(apiUrl('/shop'), body);
  }
}
