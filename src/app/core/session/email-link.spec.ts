import { Location } from '@angular/common';
import { HttpTestingController } from '@angular/common/http/testing';
import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { screen, waitFor } from '@testing-library/dom';
import { bodyOf, nextRequest, refuse } from '../../../testing/api';
import { address, openApp } from '../../../testing/open-app';
import { Visits } from '../layout/visits';
import { EmailLink } from './email-link';

const TOKEN = 'q7Hk-one_time-token';
const OTHER = 'zX3-a_newer-token';
const LOOKUP = '/api/v1/auth/register/lookup';

describe('EmailLink', () => {
  /** Everything of a page that outlives it, or that something else could read. */
  function traces(): string {
    const location = TestBed.inject(Location);
    return JSON.stringify([
      location.path(true),
      location.getState(),
      TestBed.inject(Router).url,
      TestBed.inject(Visits).lastAddressOf('/confirm-registration'),
      Object.entries(localStorage),
      Object.entries(sessionStorage),
      document.cookie,
      document.title,
      document.documentElement.outerHTML,
    ]);
  }

  it('takes the token out of the address at once, and leaves it nowhere', async () => {
    const user = await openApp(`/confirm-registration?utm=mail#${TOKEN}`);
    const button = await screen.findByRole('button', { name: 'Continuă' });

    expect(address()).toBe('/confirm-registration?utm=mail');
    expect(traces()).not.toContain(TOKEN);

    await user.click(button);
    const lookup = await nextRequest('POST', LOOKUP);
    expect(lookup.request.urlWithParams).toBe(LOOKUP);
    expect(bodyOf(lookup)).toEqual({ token: TOKEN });
    expect(traces()).not.toContain(TOKEN);
  });

  it('sends nothing before a click, because mail scanners open links', async () => {
    await openApp(`/confirm-registration#${TOKEN}`);
    await screen.findByRole('button', { name: 'Continuă' });

    TestBed.inject(HttpTestingController).verify();
  });

  it('does not log the token when something goes wrong', async () => {
    const user = await openApp(`/confirm-registration#${TOKEN}`);
    const logged = vi.spyOn(console, 'error').mockReturnValue();
    const handled = vi.spyOn(TestBed.inject(ErrorHandler), 'handleError');
    await user.click(await screen.findByRole('button', { name: 'Continuă' }));
    // An answer that is no error of the API, as from a broken proxy.
    (await nextRequest('POST', LOOKUP)).error(new ProgressEvent('error'), {
      status: 500,
      statusText: 'Broken',
    });
    await screen.findByRole('alert');
    TestBed.inject(ErrorHandler).handleError(new Error('a bug on this page'));

    expect(JSON.stringify([logged.mock.calls, handled.mock.calls])).not.toContain(TOKEN);
  });

  it('takes a link that has opened the app on a phone, also over an earlier one', async () => {
    const user = await openApp(`/confirm-registration#${TOKEN}`);
    await user.click(await screen.findByRole('button', { name: 'Continuă' }));
    refuse(await nextRequest('POST', LOOKUP), 404, 'LINK_NOT_VALID');
    await screen.findByRole('heading', { name: 'Linkul nu mai este bun' });

    TestBed.inject(EmailLink).receive(OTHER);

    await user.click(await screen.findByRole('button', { name: 'Continuă' }));
    expect(bodyOf(await nextRequest('POST', LOOKUP))).toEqual({ token: OTHER });
    expect(traces()).not.toContain(OTHER);
  });

  it('takes a second link that is pasted into the same tab', async () => {
    const user = await openApp(`/confirm-registration#${TOKEN}`);
    await user.click(await screen.findByRole('button', { name: 'Continuă' }));
    refuse(await nextRequest('POST', LOOKUP), 404, 'LINK_NOT_VALID');
    await screen.findByRole('heading', { name: 'Linkul nu mai este bun' });

    // The browser does not load a page again when only the part after "#" changes.
    const location = TestBed.inject(Location);
    location.go(`/confirm-registration#${OTHER}`);
    location.go('/elsewhere');
    location.back();

    await user.click(await screen.findByRole('button', { name: 'Continuă' }));
    expect(bodyOf(await nextRequest('POST', LOOKUP))).toEqual({ token: OTHER });
    expect(address()).toBe('/confirm-registration');
    expect(traces()).not.toContain(OTHER);
  });

  it.each([
    ['/confirm-registration', 'Continuă', LOOKUP, { email: 'ana@nord.test' }],
    [
      '/accept-invitation',
      'Vezi invitația',
      '/api/v1/auth/invitations/lookup',
      { shopName: 'Atelier Nord', email: 'ana@nord.test', role: 'MECHANIC' },
    ],
  ])('forgets on %s what the first link said once there is a second one', async (...given) => {
    const [page, button, url, answer] = given;
    const user = await openApp(`${page}#${TOKEN}`);
    await user.click(await screen.findByRole('button', { name: button }));
    (await nextRequest('POST', url)).flush(answer);
    await screen.findByText('ana@nord.test');

    const location = TestBed.inject(Location);
    location.go(`${page}#${OTHER}`);
    location.go('/elsewhere');
    location.back();

    await user.click(await screen.findByRole('button', { name: button }));
    expect(screen.queryByText('ana@nord.test')).toBeNull();
    expect(bodyOf(await nextRequest('POST', url))).toEqual({ token: OTHER });
  });

  it('says what to do when the page has been loaded again and the token is gone', async () => {
    await openApp('/reset-password');

    expect(await screen.findByRole('heading', { name: 'Deschide linkul din email' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Cere alt link' })).toBeTruthy();
  });

  it('does not offer an old outcome on the page of another link', async () => {
    const user = await openApp(`/confirm-registration#${TOKEN}`);
    await user.click(await screen.findByRole('button', { name: 'Continuă' }));
    refuse(await nextRequest('POST', LOOKUP), 404, 'LINK_NOT_VALID');
    await screen.findByRole('heading', { name: 'Linkul nu mai este bun' });

    await TestBed.inject(Router).navigateByUrl('/reset-password');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Deschide linkul din email' })).toBeTruthy();
    });
  });
});
