import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, OnDestroy, signal } from '@angular/core';
import { catchError, firstValueFrom, Observable, throwError } from 'rxjs';
import { apiUrl, queryParams } from '../../core/api/api-url';
import {
  AdminSession,
  AdminShop,
  AdminShopPage,
  AdminShopQuery,
  ChangeShopStateRequest,
  Feature,
  FeatureState,
  LoginRequest,
  SwitchFeatureRequest,
} from '../../core/api/models';

/**
 * The API ends a session after an hour. Counted here from the moment of signing in, because the clock of this device
 * may be wrong.
 */
const SESSION_MS = 60 * 60_000;

/**
 * Who is signed in as a platform admin, and what they ask for. The token lives here, in memory, and nowhere else. It
 * goes with the admin area: `AdminArea` provides this class, so leaving the area ends the session.
 */
@Injectable()
export class AdminClient implements OnDestroy {
  private readonly http = inject(HttpClient);

  private readonly token = signal<string | undefined>(undefined);
  private hour?: ReturnType<typeof setTimeout>;

  readonly signedIn = computed(() => this.token() !== undefined);
  /** The hour is over, or the API says so. Nobody has asked for it. */
  readonly expired = signal(false);
  /** What was searched for. Not in the address, as in every other list. */
  readonly search = signal('');
  /** Reasons that were typed and not sent yet, by what they are for. They outlast a session that ends in between. */
  readonly reasons = new Map<string, string>();

  ngOnDestroy(): void {
    this.signOut();
  }

  async signIn(credentials: LoginRequest): Promise<void> {
    const { token } = await firstValueFrom(
      this.http.post<AdminSession>(apiUrl('/admin/sessions'), credentials, { credentials: 'omit' }),
    );
    this.expired.set(false);
    this.token.set(token);
    this.hour = setTimeout(() => {
      this.end();
    }, SESSION_MS);
  }

  /** Works without a signal too: the token is gone from here at once, and is worth nothing after the hour. */
  signOut(): void {
    if (this.signedIn()) {
      this.send<void>('DELETE', '/admin/sessions/current').subscribe({ error: () => undefined });
    }
    this.forgetToken();
    this.reasons.clear();
    this.search.set('');
    this.expired.set(false);
  }

  shops(query: AdminShopQuery): Observable<AdminShopPage> {
    return this.send<AdminShopPage>('GET', '/admin/shops', { params: queryParams(query) });
  }

  shop(id: string): Observable<AdminShop> {
    return this.send<AdminShop>('GET', `/admin/shops/${encodeURIComponent(id)}`);
  }

  suspend(id: string, body: ChangeShopStateRequest): Observable<AdminShop> {
    return this.send<AdminShop>('POST', `/admin/shops/${encodeURIComponent(id)}/suspend`, { body });
  }

  reactivate(id: string, body: ChangeShopStateRequest): Observable<AdminShop> {
    return this.send<AdminShop>('POST', `/admin/shops/${encodeURIComponent(id)}/reactivate`, {
      body,
    });
  }

  blockMessages(id: string, body: ChangeShopStateRequest): Observable<AdminShop> {
    return this.send<AdminShop>('POST', `/admin/shops/${encodeURIComponent(id)}/messages/block`, {
      body,
    });
  }

  allowMessages(id: string, body: ChangeShopStateRequest): Observable<AdminShop> {
    return this.send<AdminShop>('POST', `/admin/shops/${encodeURIComponent(id)}/messages/allow`, {
      body,
    });
  }

  features(): Observable<FeatureState[]> {
    return this.send<FeatureState[]>('GET', '/admin/features');
  }

  switchFeature(feature: Feature, body: SwitchFeatureRequest): Observable<FeatureState> {
    return this.send<FeatureState>('PUT', `/admin/features/${feature}`, { body });
  }

  private send<Answer>(
    method: string,
    path: string,
    options: Pick<NonNullable<Parameters<HttpClient['request']>[2]>, 'body' | 'params'> = {},
  ): Observable<Answer> {
    const token = this.token() ?? '';
    return this.http
      .request<Answer>(method, apiUrl(path), {
        ...options,
        credentials: 'omit',
        headers: { Authorization: `Bearer ${token}` },
      })
      .pipe(
        catchError((error: unknown) => {
          // An answer to someone who has left must not sign out whoever came after them.
          if (
            error instanceof HttpErrorResponse &&
            error.status === 401 &&
            this.token() === token
          ) {
            this.end();
          }
          return throwError(() => error);
        }),
      );
  }

  private end(): void {
    this.forgetToken();
    this.expired.set(true);
  }

  private forgetToken(): void {
    clearTimeout(this.hour);
    this.token.set(undefined);
  }
}
