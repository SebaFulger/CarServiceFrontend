import { Location } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationInitStatus, ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { getConfig } from '@testing-library/dom';
import { userEvent, UserEvent } from '@testing-library/user-event';
import { App } from '../app/app';
import { appConfig } from '../app/app.config';
import { fileErrorInterceptor } from '../app/core/api/file-error-interceptor';
import { timeoutInterceptor } from '../app/core/api/timeout-interceptor';
import { sessionInterceptor } from '../app/core/session/session-interceptor';
import { currentUser, nextRequest, sessionOf } from './api';
import { FakePhone } from './fake-phone';
import { usePhone } from './media';

/** What the server says to a phone that signs in or refreshes. */
export function phoneSession(refreshToken: string) {
  const { accessToken, expiresInSeconds, user } = sessionOf(currentUser());
  return { accessToken, expiresInSeconds, refreshToken, user };
}

/** The app has been opened here before, and maybe someone is still signed in. */
export function install(phone: FakePhone, token?: string): void {
  phone.files.set('LIBRARY_NO_CLOUD/installed', {});
  if (token !== undefined) {
    phone.keep('session', { token, userId: 'user-ioana' });
  }
}

/** Starts the app for phones as its icon does, with only the network and the native half faked. */
export async function openPhoneApp(): Promise<UserEvent> {
  const { nativeInterceptors, nativeProviders } = await import('../app/native/providers.app');
  localStorage.setItem('carservice.language', 'ro');
  usePhone();
  TestBed.configureTestingModule({
    providers: [
      ...appConfig.providers,
      // In the same order as in `app.config.ts`, which the build for the apps gives those of the phone.
      provideHttpClient(
        withInterceptors([
          timeoutInterceptor,
          ...nativeInterceptors,
          sessionInterceptor,
          fileErrorInterceptor,
        ]),
      ),
      ...nativeProviders,
      provideHttpClientTesting(),
    ],
  });
  await TestBed.inject(ApplicationInitStatus).donePromise;
  document.body.append(document.createElement('app-root'));
  TestBed.inject(ApplicationRef).bootstrap(App);
  return userEvent.setup({ delay: null });
}

/** Answers the refresh with which every start of someone who is signed in begins. */
export async function letIn(): Promise<void> {
  (await nextRequest('POST', '/api/v1/auth/mobile/refresh')).flush(phoneSession('refresh-2'));
}

/** Waits until the app is on this page. The first one is loaded on the way, which takes long on a busy machine. */
export function arriveAt(address: string): Promise<void> {
  return vi.waitFor(
    () => {
      expect(TestBed.inject(Location).path(true)).toBe(address);
    },
    { timeout: getConfig().asyncUtilTimeout },
  );
}
