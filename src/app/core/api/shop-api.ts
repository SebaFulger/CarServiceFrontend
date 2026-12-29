import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl } from './api-url';
import { CloseShopRequest, Shop, ShopClosure, UpdateShopRequest } from './models';

@Injectable({ providedIn: 'root' })
export class ShopApi {
  private readonly http = inject(HttpClient);

  get(): Observable<Shop> {
    return this.http.get<Shop>(apiUrl('/shop'));
  }

  update(body: UpdateShopRequest): Observable<Shop> {
    return this.http.put<Shop>(apiUrl('/shop'), body);
  }

  /** Ends every session of the shop, this one too. */
  close(body: CloseShopRequest): Observable<ShopClosure> {
    return this.http.post<ShopClosure>(apiUrl('/shop/closure'), body);
  }
}
