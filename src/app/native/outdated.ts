import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { tap } from 'rxjs';
import { apiUrl } from '../core/api/api-url';
import { builtIn } from './page';

/** 426: this version is under the minimum of the server (ADR 0020). */
const UPGRADE_REQUIRED = 426;

@Injectable({ providedIn: 'root' })
export class Outdated {
  private readonly found = signal(false);

  readonly yes = this.found.asReadonly();

  set(): void {
    this.found.set(true);
  }
}

/** Tells the server which app is asking, and listens for the answer that it is too old. */
export const versionInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith(apiUrl('/'))) {
    return next(request);
  }
  const outdated = inject(Outdated);
  const version = `${Capacitor.getPlatform()}/${builtIn('app-version')}`;
  return next(request.clone({ setHeaders: { 'X-Client-Version': version } })).pipe(
    tap({
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === UPGRADE_REQUIRED) {
          outdated.set();
        }
      },
    }),
  );
};
