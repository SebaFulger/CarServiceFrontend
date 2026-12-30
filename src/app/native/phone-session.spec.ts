import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationInitStatus, ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { eventually } from '../../testing/eventually';
import {
  bodyOf,
  currentUser,
  loseConnection,
  nextRequest,
  refuse,
  sessionOf,
} from '../../testing/api';
import { FakePhone } from '../../testing/fake-phone';
import { appConfig } from '../app.config';
import { Session } from '../core/session/session';

const LOGIN = '/api/v1/auth/mobile/login';
const REFRESH = '/api/v1/auth/mobile/refresh';
const LOGOUT = '/api/v1/auth/mobile/logout';
const PASSWORD = { email: 'ioana@atelier-nord.test', password: 'o parola lunga' };
const MARKER = 'LIBRARY_NO_CLOUD/installed';

const phone = new FakePhone('ios');

/** What the server says to a phone. */
function answer(refreshToken: string, accessToken = 'access-1') {
  const { expiresInSeconds, user } = sessionOf(currentUser());
  return { accessToken, expiresInSeconds, refreshToken, user };
}

describe('the session on a phone', () => {
  beforeEach(() => {
    phone.reset();
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  async function start(): Promise<Session> {
    const { nativeProviders } = await import('./providers.app');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, ...nativeProviders, provideHttpClientTesting()],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    TestBed.inject(ApplicationRef).tick();
    return TestBed.inject(Session);
  }

  function installed(token?: string): void {
    phone.files.set(MARKER, {});
    if (token !== undefined) {
      phone.keep('session', { token, userId: 'user-ioana' });
    }
  }

  async function signedIn(token = 'refresh-1'): Promise<Session> {
    installed('refresh-0');
    const session = await start();
    (await nextRequest('POST', REFRESH)).flush(answer(token));
    await session.settled;
    return session;
  }

  it('keeps the token in the vault, only on this phone, before the session is used', async () => {
    installed();
    const session = await start();
    await session.settled;
    const signingIn = session.signIn(PASSWORD);
    const request = await nextRequest('POST', LOGIN);
    expect(bodyOf(request)).toEqual(PASSWORD);
    request.flush(answer('refresh-1'));
    await signingIn;

    expect(session.status()).toBe('authenticated');
    expect(phone.kept('session')).toEqual({ token: 'refresh-1', userId: 'user-ioana' });
    // kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    expect([...phone.access]).toEqual([1]);
    expect(JSON.stringify(localStorage)).not.toContain('refresh-1');
  });

  it('is there again after the app was closed, with a new token', async () => {
    installed('refresh-1');
    const session = await start();
    const request = await nextRequest('POST', REFRESH);
    expect(bodyOf(request)).toEqual({ refreshToken: 'refresh-1' });
    request.flush(answer('refresh-2'));
    await session.settled;

    expect(session.status()).toBe('authenticated');
    expect(phone.kept('session')).toMatchObject({ token: 'refresh-2' });
  });

  it('does not survive that the app was deleted, although iOS keeps the vault', async () => {
    phone.keep('session', { token: 'refresh-1', userId: 'user-ioana' });
    phone.keep('leaving', ['refresh-0']);
    const session = await start();
    await session.settled;

    expect(session.status()).toBe('anonymous');
    expect(phone.vault.size).toBe(0);
    expect(phone.files.has(MARKER)).toBe(true);
  });

  it('keeps the old token when the answer is lost, and the next start uses it', async () => {
    installed('refresh-1');
    const before = await start();
    loseConnection(await nextRequest('POST', REFRESH));
    await eventually(() => {
      expect(before.restoreProblem()?.code).toBe('OFFLINE');
    });
    expect(phone.kept('session')).toMatchObject({ token: 'refresh-1' });

    const session = await start();
    const request = await nextRequest('POST', REFRESH);
    expect(bodyOf(request)).toEqual({ refreshToken: 'refresh-1' });
    request.flush(answer('refresh-2'));
    await session.settled;
    expect(session.status()).toBe('authenticated');
  });

  it('signs nobody out because the vault does not answer', async () => {
    installed('refresh-1');
    phone.vaultFails = true;
    const session = await start();
    await eventually(() => {
      expect(session.restoreProblem()?.code).toBe('UNEXPECTED');
    });
    phone.vaultFails = false;
    const again = session.restore();
    (await nextRequest('POST', REFRESH)).flush(answer('refresh-2'));
    await again;

    expect(session.status()).toBe('authenticated');
  });

  it('is renewed only once, however many requests need it at the same time', async () => {
    const session = await signedIn();
    const renewed = Promise.all([
      session.renew('access-1'),
      session.renew('access-1'),
      session.renew('access-1'),
    ]);
    // `expectOne` in there fails if there are two.
    (await nextRequest('POST', REFRESH)).flush(answer('refresh-2', 'access-2'));

    expect(await renewed).toEqual(['access-2', 'access-2', 'access-2']);
    expect(phone.kept('session')).toMatchObject({ token: 'refresh-2' });
    await nextRequest('GET', '/api/v1/offline-copy');
  });

  it('is forgotten when the server has ended it', async () => {
    installed('refresh-1');
    const session = await start();
    refuse(await nextRequest('POST', REFRESH), 401, 'SESSION_ENDED');
    await session.settled;

    expect(session.endReason()).toBe('ended');
    await eventually(() => {
      expect(phone.kept('session')).toBeUndefined();
    });
  });

  it('ends on the server when the person signs out', async () => {
    const session = await signedIn();
    await session.signOut();

    const request = await nextRequest('POST', LOGOUT);
    expect(bodyOf(request)).toEqual({ refreshToken: 'refresh-1' });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await eventually(() => {
      expect(phone.kept('leaving')).toEqual([]);
    });
    expect(session.endReason()).toBe('signed-out');
    expect(phone.kept('session')).toBeUndefined();
  });

  it('ends here without a signal, and on the server at the next start with one', async () => {
    const session = await signedIn();
    await session.signOut();
    loseConnection(await nextRequest('POST', LOGOUT));

    expect(session.endReason()).toBe('signed-out');
    expect(phone.kept('session')).toBeUndefined();
    expect(phone.kept('leaving')).toEqual(['refresh-1']);

    const later = await start();
    const request = await nextRequest('POST', LOGOUT);
    expect(bodyOf(request)).toEqual({ refreshToken: 'refresh-1' });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await eventually(() => {
      expect(phone.kept('leaving')).toEqual([]);
    });
    expect(later.status()).toBe('anonymous');
  });
});
