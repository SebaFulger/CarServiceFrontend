import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl } from './api-url';
import {
  AcceptTermsRequest,
  ApiShopSettings,
  CloseShopRequest,
  Shop,
  ShopClosure,
  UpdateShopRequest,
  UpdateShopSettingsRequest,
} from './models';

@Injectable({ providedIn: 'root' })
export class ShopApi {
  private readonly http = inject(HttpClient);

  get(): Observable<Shop> {
    return this.http.get<Shop>(apiUrl('/shop'));
  }

  update(body: UpdateShopRequest): Observable<Shop> {
    return this.http.put<Shop>(apiUrl('/shop'), body);
  }

  /** When the shop is open, and what it writes to its customers. */
  settings(): Observable<ApiShopSettings> {
    return this.http.get<ApiShopSettings>(apiUrl('/shop/settings'));
  }

  updateSettings(body: UpdateShopSettingsRequest): Observable<ApiShopSettings> {
    return this.http.put<ApiShopSettings>(apiUrl('/shop/settings'), body);
  }

  acceptTerms(body: AcceptTermsRequest): Observable<void> {
    return this.http.put<void>(apiUrl('/shop/terms'), body);
  }

  /** Ends every session of the shop, this one too. */
  close(body: CloseShopRequest): Observable<ShopClosure> {
    return this.http.post<ShopClosure>(apiUrl('/shop/closure'), body);
  }
}
