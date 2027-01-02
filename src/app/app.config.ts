import { provideHttpClient, withInterceptors, withXsrfConfiguration } from '@angular/common/http';
import {
  ApplicationConfig,
  ErrorHandler,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideRouter,
  TitleStrategy,
  UrlSerializer,
  withComponentInputBinding,
  withInMemoryScrolling,
  withNavigationErrorHandler,
  withPreloading,
  withRouterConfig,
} from '@angular/router';
import { routes } from './app.routes';
import { fileErrorInterceptor } from './core/api/file-error-interceptor';
import { timeoutInterceptor } from './core/api/timeout-interceptor';
import { ErrorReports } from './core/errors/error-reports';
import { provideTexts } from './core/i18n/provide-texts';
import { AddressReader } from './core/layout/address-reader';
import { NavigationFailure } from './core/layout/navigation-failure';
import { PageTitle } from './core/layout/page-title';
import { PreloadWhenSignedIn } from './core/layout/preload-when-signed-in';
import { EmailLink } from './core/session/email-link';
import { sessionInterceptor } from './core/session/session-interceptor';
import { startSession } from './core/session/start-session';
import { nativeInterceptors, nativeProviders } from './native/providers';

/** The app for browsers and that for phones differ only in these two. Tests start both, whichever is being built. */
export function configWith(
  providers: typeof nativeProviders,
  interceptors: typeof nativeInterceptors,
): ApplicationConfig {
  return {
    providers: [
      provideBrowserGlobalErrorListeners(),
      { provide: ErrorHandler, useClass: ErrorReports },
      provideRouter(
        routes,
        withComponentInputBinding(),
        // Only says where each page was scrolled to. `ScrollReturn` goes there.
        withInMemoryScrolling(),
        withPreloading(PreloadWhenSignedIn),
        withNavigationErrorHandler((error) => {
          inject(NavigationFailure).handle(error);
        }),
        withRouterConfig({
          // Pressing "back" and then staying on an unsaved form must leave the history as it was.
          canceledNavigationResolution: 'computed',
          resolveNavigationPromiseOnError: true,
        }),
      ),
      { provide: TitleStrategy, useExisting: PageTitle },
      { provide: UrlSerializer, useExisting: AddressReader },
      provideHttpClient(
        withInterceptors([
          timeoutInterceptor,
          ...interceptors,
          sessionInterceptor,
          fileErrorInterceptor,
        ]),
        withXsrfConfiguration({ cookieName: 'XSRF-TOKEN', headerName: 'X-XSRF-TOKEN' }),
      ),
      provideTexts(),
      // The router starts after this, and must not find the token of a link in the address.
      provideAppInitializer(() => void inject(EmailLink)),
      // The app starts without waiting for the answer. Guards wait for it.
      provideAppInitializer(startSession),
      // Last, so that they take the place of what stands above.
      ...providers,
    ],
  };
}

export const appConfig = configWith(nativeProviders, nativeInterceptors);
