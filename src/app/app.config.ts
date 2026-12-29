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
import { timeoutInterceptor } from './core/api/timeout-interceptor';
import { ErrorReports } from './core/errors/error-reports';
import { provideTexts } from './core/i18n/provide-texts';
import { AddressReader } from './core/layout/address-reader';
import { NavigationFailure } from './core/layout/navigation-failure';
import { PageTitle } from './core/layout/page-title';
import { PreloadWhenSignedIn } from './core/layout/preload-when-signed-in';
import { EmailLink } from './core/session/email-link';
import { Session } from './core/session/session';
import { sessionInterceptor } from './core/session/session-interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: ErrorReports },
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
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
      withInterceptors([timeoutInterceptor, sessionInterceptor]),
      withXsrfConfiguration({ cookieName: 'XSRF-TOKEN', headerName: 'X-XSRF-TOKEN' }),
    ),
    provideTexts(),
    // The router starts after this, and must not find the token of a link in the address.
    provideAppInitializer(() => void inject(EmailLink)),
    // The app starts without waiting for the answer. Guards wait for it.
    provideAppInitializer(() => void inject(Session).restore()),
  ],
};
