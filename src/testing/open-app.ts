import { Location } from '@angular/common';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationInitStatus, ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { userEvent, UserEvent } from '@testing-library/user-event';
import { App } from '../app/app';
import { appConfig } from '../app/app.config';
import { Role } from '../app/core/api/models';
import { LanguageCode } from '../app/core/i18n/language';
import { currentUser, nextRequest, sessionOf } from './api';

interface Visit {
  /** Left out for a visitor who is not signed in. */
  readonly as?: Role;
  readonly language?: LanguageCode;
}

/** Opens the whole app at an address, with only the network faked. */
export async function openApp(
  address: string,
  { as, language = 'ro' }: Visit = {},
): Promise<UserEvent> {
  localStorage.setItem('carservice.language', language);
  if (as !== undefined) {
    localStorage.setItem('carservice.session', 'open');
    document.cookie = 'XSRF-TOKEN=csrf-1; path=/';
  }
  TestBed.configureTestingModule({
    providers: [...appConfig.providers, provideHttpClientTesting()],
  });
  await TestBed.inject(ApplicationInitStatus).donePromise;
  TestBed.inject(Location).go(address);
  document.body.append(document.createElement('app-root'));
  TestBed.inject(ApplicationRef).bootstrap(App);
  if (as !== undefined) {
    (await nextRequest('POST', '/api/v1/auth/refresh')).flush(sessionOf(currentUser(as)));
  }
  return userEvent.setup({ delay: null });
}

/** The address bar. */
export function address(): string {
  return TestBed.inject(Location).path();
}

/** What an element says, without the line breaks of the template. */
export function textOf(element: Element): string {
  return element.textContent.replace(/\s+/g, ' ').trim();
}
