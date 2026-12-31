import { Location, PlatformLocation } from '@angular/common';
import { MOCK_PLATFORM_LOCATION_CONFIG } from '@angular/common/testing';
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
  /** Has signed in here before. The test answers the refresh. */
  readonly returning?: boolean;
  readonly language?: LanguageCode;
}

/** Where the fake address bar begins. */
const PAGE = 'http://_empty_';

/** Opens the whole app at an address, with only the network faked. */
export async function openApp(
  address: string,
  { as, returning = as !== undefined, language = 'ro' }: Visit = {},
): Promise<UserEvent> {
  localStorage.setItem('carservice.language', language);
  if (returning) {
    localStorage.setItem('carservice.session', 'open');
    document.cookie = 'XSRF-TOKEN=csrf-1; path=/';
  }
  // The token of a link from an email has to be there before the app starts, or nobody would take it out.
  const link = { provide: MOCK_PLATFORM_LOCATION_CONFIG, useValue: { startUrl: PAGE + address } };
  TestBed.configureTestingModule({
    providers: [
      ...appConfig.providers,
      provideHttpClientTesting(),
      ...(address.includes('#') ? [link] : []),
    ],
  });
  if (!address.includes('#')) {
    TestBed.inject(Location).go(address);
  }
  await start(as);
  return userEvent.setup({ delay: null });
}

/** Loads the page again. Only what the browser keeps survives: its history, the storage and the cookies. */
export async function reloadApp(as: Role): Promise<void> {
  const history = TestBed.inject(PlatformLocation);
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  TestBed.configureTestingModule({
    providers: [
      ...appConfig.providers,
      provideHttpClientTesting(),
      { provide: PlatformLocation, useValue: history },
    ],
  });
  await start(as);
}

async function start(as: Role | undefined): Promise<void> {
  await TestBed.inject(ApplicationInitStatus).donePromise;
  document.body.append(document.createElement('app-root'));
  TestBed.inject(ApplicationRef).bootstrap(App);
  if (as !== undefined) {
    (await nextRequest('POST', '/api/v1/auth/refresh')).flush(sessionOf(currentUser(as)));
  }
}

/** The address bar. */
export function address(): string {
  return TestBed.inject(Location).path();
}

/** Waits until the page shows what has just happened. */
export async function drawn(): Promise<void> {
  await new Promise((done) => setTimeout(done));
}

/** Types as people do, who see where Enter has led them before they go on. */
export async function typeAlong(user: UserEvent, keys: string): Promise<void> {
  for (const part of keys.split(/(?<=\{Enter\})/)) {
    await user.keyboard(part);
    await drawn();
  }
}

/** What an element says, without the line breaks of the template. */
export function textOf(element: Element): string {
  return element.textContent.replace(/\s+/g, ' ').trim();
}

/** What each of several entries says, with a space between its parts, which stand below each other. */
export function linesOf(entries: Iterable<Element>): string[] {
  return [...entries].map((entry) => [...entry.children].map(textOf).join(' '));
}

/** What a screen reader says is wrong with a field, or nothing if it is fine. */
export function mistakeIn(field: Element): string | undefined {
  const [error] = (field.getAttribute('aria-describedby') ?? '').split(' ');
  const note = document.getElementById(error);
  return field.getAttribute('aria-invalid') === 'true' && note ? textOf(note) : undefined;
}
