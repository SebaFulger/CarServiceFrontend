import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { screen } from '@testing-library/dom';
import { FakePhone } from '../../testing/fake-phone';
import { arriveAt, install, letIn, openPhoneApp } from '../../testing/open-phone-app';
import { EmailLink } from '../core/session/email-link';

const SITE = 'https://app.carservice.test';
const VEHICLE = '/vehicles/0193a000-0000-7000-8000-00000000000a';

const phone = new FakePhone('android');

describe('a link that opens the app', () => {
  beforeEach(() => {
    phone.reset();
    install(phone);
    document.head.insertAdjacentHTML('beforeend', `<meta name="api-origin" content="${SITE}" />`);
  });

  afterEach(() => {
    document.head.querySelector('meta[name="api-origin"]')?.remove();
  });

  const address = () => TestBed.inject(Location).path(true);

  it('shows the page of an email, and the token is in no address', async () => {
    await openPhoneApp();
    phone.tell('appUrlOpen', { url: `${SITE}/accept-invitation#token-1` });

    await arriveAt('/accept-invitation');
    expect(TestBed.inject(EmailLink).state()).toBe('ready');
  });

  it('shows a car to someone who is signed in', async () => {
    install(phone, 'refresh-1');
    await openPhoneApp();
    phone.tell('appUrlOpen', { url: SITE + VEHICLE });
    await letIn();

    await arriveAt(VEHICLE);
  });

  it.each([
    ['for a customer', `${SITE}/s#token-1`],
    ['of the admin area', `${SITE}/admin`],
    ['without its token', `${SITE}/accept-invitation`],
    ['of another site', 'https://evil.test/accept-invitation#token-1'],
    ['of another kind', 'carservice://accept-invitation#token-1'],
    ['that leads somewhere else', `${SITE}/vehicles/../admin`],
    ['that is none', 'x'],
  ])('is not taken if it is one %s', async (_kind, url) => {
    await openPhoneApp();
    await screen.findByRole('heading', { level: 1 });
    const before = address();
    phone.tell('appUrlOpen', { url });
    await new Promise((later) => setTimeout(later, 50));

    expect(address()).toBe(before);
    expect(TestBed.inject(EmailLink).state()).toBe('missing');
  });
});
