import { HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, Subject, throwError } from 'rxjs';
import { eventually } from '../../../testing/eventually';
import {
  closedElsewhere,
  currentUser,
  loseConnection,
  nextRequest,
  queryOf,
  refuse,
  sessionOf,
} from '../../../testing/api';
import { VEHICLE } from '../../../testing/records';
import { appConfig } from '../../app.config';
import { VehiclesApi } from '../api/vehicles-api';
import { AppRestart } from '../layout/app-restart';
import { Session } from './session';
import { SessionKeeper } from './session-keeper';

const REFRESH = '/api/v1/auth/refresh';
const HINT = 'carservice.session';

const VLAD = { ...currentUser(), id: 'user-vlad' };

describe('Session', () => {
  const restart = { here: vi.fn(), at: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        provideHttpClientTesting(),
        { provide: AppRestart, useValue: restart },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    TestBed.inject(HttpTestingController).verify();
  });

  function returningUser(): Session {
    localStorage.setItem(HINT, 'open');
    document.cookie = 'XSRF-TOKEN=csrf-1; path=/';
    return TestBed.inject(Session);
  }

  async function signedIn(): Promise<Session> {
    const session = returningUser();
    (await nextRequest('POST', REFRESH)).flush(sessionOf(currentUser()));
    await session.settled;
    return session;
  }

  function otherTab(): { received: unknown[]; channel: BroadcastChannel } {
    const received: unknown[] = [];
    const channel = new BroadcastChannel('carservice.session');
    channel.addEventListener('message', (event: MessageEvent<unknown>) =>
      received.push(event.data),
    );
    return { received, channel };
  }

  it('sends no request for a visitor who has never signed in here', async () => {
    const session = TestBed.inject(Session);
    await session.settled;

    expect(session.status()).toBe('anonymous');
    expect(session.endReason()).toBeUndefined();
  });

  it('restores the session of an earlier visit with the CSRF header', async () => {
    const session = returningUser();
    expect(session.status()).toBe('restoring');

    const refresh = await nextRequest('POST', REFRESH);
    expect(refresh.request.headers.get('X-XSRF-TOKEN')).toBe('csrf-1');
    refresh.flush(sessionOf(currentUser()));
    await session.settled;

    expect(session.status()).toBe('authenticated');
    expect(session.user()?.fullName).toBe('Ioana Șerban');
    expect(session.shop()?.name).toBe('Atelier Nord');
  });

  it('gets a CSRF cookie first when the browser has lost it', async () => {
    localStorage.setItem(HINT, 'open');
    const session = TestBed.inject(Session);

    const csrf = await nextRequest('GET', '/api/v1/auth/csrf');
    document.cookie = 'XSRF-TOKEN=csrf-2; path=/';
    csrf.flush(null, { status: 204, statusText: 'No Content' });
    const refresh = await nextRequest('POST', REFRESH);
    expect(refresh.request.headers.get('X-XSRF-TOKEN')).toBe('csrf-2');
    refresh.flush(sessionOf(currentUser()));
    await session.settled;

    expect(session.status()).toBe('authenticated');
  });

  it('waits for a CSRF cookie that the browser shows late', async () => {
    localStorage.setItem(HINT, 'open');
    const session = TestBed.inject(Session);

    (await nextRequest('GET', '/api/v1/auth/csrf')).flush(null);
    await new Promise((later) => setTimeout(later, 120));
    TestBed.inject(HttpTestingController).expectNone(REFRESH);
    document.cookie = 'XSRF-TOKEN=csrf-2; path=/';
    const refresh = await nextRequest('POST', REFRESH);
    expect(refresh.request.headers.get('X-XSRF-TOKEN')).toBe('csrf-2');
    refresh.flush(sessionOf(currentUser()));
    await session.settled;

    expect(session.status()).toBe('authenticated');
  });

  it('replaces a stale CSRF cookie and tries once more', async () => {
    const session = returningUser();

    refuse(await nextRequest('POST', REFRESH), 403, 'CSRF_FAILED');
    (await nextRequest('GET', '/api/v1/auth/csrf')).flush(null);
    (await nextRequest('POST', REFRESH)).flush(sessionOf(currentUser()));
    await session.settled;

    expect(session.status()).toBe('authenticated');
  });

  it('forgets a session that the server has ended', async () => {
    const session = returningUser();

    refuse(await nextRequest('POST', REFRESH), 401, 'SESSION_ENDED');
    await session.settled;

    expect(session.status()).toBe('anonymous');
    expect(session.endReason()).toBe('ended');
    expect(localStorage.getItem(HINT)).toBeNull();
  });

  it('repeats a refresh whose answer was lost', async () => {
    vi.useFakeTimers();
    const session = returningUser();

    loseConnection(await nextRequest('POST', REFRESH));
    (await nextRequest('POST', REFRESH)).flush(sessionOf(currentUser()));
    await session.settled;

    expect(session.status()).toBe('authenticated');
  });

  it('does not sign anyone out because the network is down', async () => {
    vi.useFakeTimers();
    const session = returningUser();

    loseConnection(await nextRequest('POST', REFRESH));
    loseConnection(await nextRequest('POST', REFRESH));
    await eventually(() => {
      expect(session.restoreProblem()?.code).toBe('OFFLINE');
    });
    expect(session.status()).toBe('restoring');
    expect(localStorage.getItem(HINT)).toBe('open');

    const again = session.restore();
    (await nextRequest('POST', REFRESH)).flush(sessionOf(currentUser()));
    await again;
    expect(session.status()).toBe('authenticated');
  });

  it('never stores the access token', async () => {
    await signedIn();

    const stored = [localStorage, sessionStorage].map((storage) => JSON.stringify(storage));
    expect(stored).toEqual(['{"carservice.session":"session-of-user-ioana"}', '{}']);
    expect(document.cookie).not.toContain('token-1');
  });

  it('stays signed out after a refused sign-in', async () => {
    const session = TestBed.inject(Session);
    const attempt = session.signIn({ email: 'ioana@atelier-nord.test', password: 'wrong' });

    refuse(await nextRequest('POST', '/api/v1/auth/login'), 401, 'INVALID_CREDENTIALS');

    await expect(attempt).rejects.toMatchObject({ status: 401 });
    expect(session.status()).toBe('anonymous');
  });

  it('tells the other tabs who has signed in', async () => {
    const session = TestBed.inject(Session);
    await session.settled;
    const { received } = otherTab();
    const signedInNow = sessionOf(currentUser());

    const done = session.signIn({ email: 'ioana@atelier-nord.test', password: 'parola' });
    (await nextRequest('POST', '/api/v1/auth/login')).flush(signedInNow);
    await done;

    expect(received).toEqual([
      { type: 'renewed', session: signedInNow, expiresAt: expect.any(Number) as number },
    ]);
  });

  it('renews a token that would not outlast a large file, and no other', async () => {
    const session = await signedIn();
    vi.useFakeTimers({ toFake: ['Date'] });
    await session.freshen();
    vi.setSystemTime(Date.now() + 11 * 60_000);

    const done = session.freshen();
    (await nextRequest('POST', REFRESH)).flush(sessionOf(currentUser(), 'token-2'));
    await done;

    expect(session.accessToken).toBe('token-2');
    await session.freshen();
  });

  it('knows how old a token is that another tab has renewed while the phone was locked', async () => {
    const session = await signedIn();
    otherTab().channel.postMessage({
      type: 'renewed',
      session: sessionOf(currentUser(), 'token-2'),
      expiresAt: Date.now() - 60_000,
    });

    const done = session.freshen();
    (await nextRequest('POST', REFRESH)).flush(sessionOf(currentUser(), 'token-3'));
    await done;

    expect(session.accessToken).toBe('token-3');
  });

  it('signs out here and in the other tabs', async () => {
    const session = await signedIn();
    const { received } = otherTab();

    const done = session.signOut();
    const logout = await nextRequest('POST', '/api/v1/auth/logout');
    expect(logout.request.headers.get('X-XSRF-TOKEN')).toBe('csrf-1');
    expect(logout.request.headers.has('Authorization')).toBe(false);
    expect(queryOf(logout)).toEqual({ sessionId: 'session-of-user-ioana' });
    logout.flush(null, { status: 204, statusText: 'No Content' });
    await done;

    expect(session.status()).toBe('anonymous');
    expect(session.accessToken).toBeUndefined();
    expect(localStorage.getItem(HINT)).toBeNull();
    expect(received).toEqual([
      { type: 'closed', reason: 'signed-out', sessionId: 'session-of-user-ioana' },
    ]);
  });

  it('signs out of a session that the server has not named', async () => {
    const session = returningUser();
    const { sessionId, ...unnamed } = sessionOf(currentUser());
    (await nextRequest('POST', REFRESH)).flush(unnamed);
    await session.settled;

    const done = session.signOut();
    const logout = await nextRequest('POST', '/api/v1/auth/logout');
    expect(sessionId).toBeTruthy();
    expect(queryOf(logout)).toEqual({});
    logout.flush(null);
    await done;

    expect(session.status()).toBe('anonymous');
    expect(localStorage.getItem(HINT)).toBeNull();
  });

  it('does not pretend to have signed out when the server is out of reach', async () => {
    const session = await signedIn();
    const done = session.signOut();

    loseConnection(await nextRequest('POST', '/api/v1/auth/logout'));

    await expect(done).rejects.toMatchObject({ status: 0 });
    expect(session.status()).toBe('authenticated');
  });

  it('follows another tab that signs out', async () => {
    const session = await signedIn();

    otherTab().channel.postMessage(closedElsewhere('signed-out'));

    expect(session.status()).toBe('anonymous');
    expect(session.endReason()).toBe('signed-out');
  });

  it('uses the token that another tab has fetched instead of refreshing again', async () => {
    const session = await signedIn();

    otherTab().channel.postMessage({
      type: 'renewed',
      session: sessionOf(currentUser(), 'token-2'),
    });

    expect(await session.renew('token-1')).toBe('token-2');
    expect(restart.at).not.toHaveBeenCalled();
  });

  it('leaves the session alone when someone else has signed in while signing out waited', async () => {
    const session = await signedIn();
    let release!: () => void;
    const lock = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal('navigator', {
      languages: ['ro'],
      locks: {
        request: (_name: string, _options: unknown, work: () => unknown) => lock.then(work),
      },
    });
    const leaving = session.signOut();

    otherTab().channel.postMessage({
      type: 'renewed',
      session: sessionOf({ ...currentUser(), id: 'user-vlad' }, 'token-9'),
    });
    release();
    await leaving;

    // The cookie belongs to the other person by now, so this would sign them out.
    TestBed.inject(HttpTestingController).expectNone('/api/v1/auth/logout');
  });

  it('says nothing to the other tabs when someone else signs in while it signs out', async () => {
    // The lock can be granted before the message about the next person arrives.
    const session = await signedIn();
    const { received, channel } = otherTab();
    const leaving = session.signOut();
    const logout = await nextRequest('POST', '/api/v1/auth/logout');

    channel.postMessage({ type: 'renewed', session: sessionOf(VLAD, 'token-9') });
    logout.flush(null);
    await leaving;

    expect(received).toEqual([]);
    expect(localStorage.getItem(HINT)).toBe('session-of-user-vlad');
  });

  it('leaves the mark of whoever has signed in since, although nothing is heard of them', async () => {
    // Their tab is closed, or has only just begun to load, so it cannot put the mark back.
    const session = await signedIn();
    const leaving = session.signOut();
    const logout = await nextRequest('POST', '/api/v1/auth/logout');
    localStorage.setItem(HINT, 'session-of-user-vlad');
    logout.flush(null);
    await leaving;

    expect(session.status()).toBe('anonymous');
    expect(localStorage.getItem(HINT)).toBe('session-of-user-vlad');
  });

  it('leaves it as well when an earlier session turns out to be over', async () => {
    const session = returningUser();
    const refresh = await nextRequest('POST', REFRESH);
    localStorage.setItem(HINT, 'session-of-user-vlad');
    refuse(refresh, 401, 'SESSION_ENDED');
    await session.settled;

    expect(localStorage.getItem(HINT)).toBe('session-of-user-vlad');
  });

  it('stays open when a tab says goodbye to a session that is over already', async () => {
    const session = returningUser();
    (await nextRequest('POST', REFRESH)).flush(sessionOf(VLAD));
    await session.settled;

    otherTab().channel.postMessage(closedElsewhere('signed-out'));

    expect(session.user()?.id).toBe('user-vlad');
    expect(localStorage.getItem(HINT)).toBe('session-of-user-vlad');
  });

  it('does not wait for a refresh that was meant for the person before', async () => {
    let release!: () => void;
    const lock = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal('navigator', {
      languages: ['ro'],
      locks: {
        request: (_name: string, _options: unknown, work: () => unknown) => lock.then(work),
      },
    });
    const session = returningUser();
    otherTab().channel.postMessage({ type: 'renewed', session: sessionOf(VLAD, 'token-of-vlad') });
    await session.settled;

    const renewed = session.renew('token-of-vlad');
    release();
    (await nextRequest('POST', REFRESH)).flush(sessionOf(VLAD, 'token-2-of-vlad'));

    expect(await renewed).toBe('token-2-of-vlad');
    expect(session.status()).toBe('authenticated');
  });

  it('starts over without the last search when someone else has signed in from another tab', async () => {
    await signedIn();

    otherTab().channel.postMessage({
      type: 'renewed',
      session: sessionOf({ ...currentUser(), id: 'user-vlad' }, 'token-9'),
    });

    expect(restart.at).toHaveBeenCalledExactlyOnceWith('/today', { replaceUrl: true });
  });

  it('refreshes under a lock that all tabs share', async () => {
    const request = vi.fn((_name: string, _options: unknown, work: () => Promise<unknown>) =>
      work(),
    );
    vi.stubGlobal('navigator', { languages: ['ro'], locks: { request } });

    await signedIn();

    expect(request).toHaveBeenCalledOnce();
    expect(request.mock.calls[0]?.[0]).toBe('carservice.session');
  });

  it('refreshes anyway when a sleeping tab keeps the lock', async () => {
    vi.useFakeTimers();
    const timeout = AbortSignal.abort(new DOMException('Timed out', 'TimeoutError'));
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout);
    vi.stubGlobal('navigator', {
      languages: ['ro'],
      locks: { request: () => Promise.reject(timeout.reason as Error) },
    });

    const session = await signedIn();

    expect(session.status()).toBe('authenticated');
  });

  describe('in the app, which keeps a session in its own way', () => {
    const keeper = {
      known: vi.fn(),
      remembered: vi.fn(),
      login: vi.fn(),
      refresh: vi.fn(),
      logout: vi.fn(),
      adopted: vi.fn(),
      forget: vi.fn(),
    };

    beforeEach(() => {
      TestBed.overrideProvider(SessionKeeper, { useValue: keeper });
      keeper.known.mockResolvedValue(true);
      keeper.remembered.mockResolvedValue(undefined);
      keeper.refresh.mockImplementation(() => of(sessionOf(currentUser())));
    });

    it('waits for the answer of the vault, and leaves nothing in the browser', async () => {
      const vault = new Subject<boolean>();
      keeper.known.mockReturnValue(firstValueFrom(vault));
      const session = TestBed.inject(Session);
      expect(session.status()).toBe('restoring');

      vault.next(true);
      await session.settled;

      expect(session.status()).toBe('authenticated');
      expect(keeper.adopted).toHaveBeenCalledExactlyOnceWith('session-of-user-ioana');
      expect(localStorage.getItem(HINT)).toBeNull();
      expect(document.cookie).toBe('');
    });

    it('asks no server when the vault is empty', async () => {
      keeper.known.mockResolvedValue(false);
      const session = TestBed.inject(Session);
      await session.settled;

      expect(session.status()).toBe('anonymous');
      expect(keeper.refresh).not.toHaveBeenCalled();
    });

    describe('and remembers who was here', () => {
      const offline = () =>
        throwError(() => new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') }));

      beforeEach(() => {
        keeper.remembered.mockResolvedValue({ sessionId: 'phone', user: currentUser('MECHANIC') });
      });

      it('goes on at once without a signal, and asks again with the next request', async () => {
        keeper.refresh.mockImplementation(offline);
        const session = TestBed.inject(Session);
        await session.settled;
        expect(session.status()).toBe('authenticated');
        expect(session.user()?.role).toBe('MECHANIC');
        expect(session.accessToken).toBeUndefined();

        const lost = firstValueFrom(TestBed.inject(VehiclesApi).get('vehicle-logan'));
        await expect(lost).rejects.toMatchObject({ status: 0 });
        TestBed.inject(HttpTestingController).expectNone('/api/v1/vehicles/vehicle-logan');

        keeper.refresh.mockImplementation(() => of(sessionOf(currentUser('OWNER'))));
        const found = firstValueFrom(TestBed.inject(VehiclesApi).get('vehicle-logan'));
        const request = await nextRequest('GET', '/api/v1/vehicles/vehicle-logan');
        expect(request.request.headers.get('Authorization')).toBe('Bearer token-1');
        request.flush(VEHICLE);
        await found;
        // An owner may have changed the role meanwhile.
        expect(session.user()?.role).toBe('OWNER');
      });

      it('sends away whoever may not work here any more, as soon as the server says so', async () => {
        const answer = new Subject<never>();
        keeper.refresh.mockReturnValue(answer);
        const session = TestBed.inject(Session);
        await session.settled;
        expect(session.status()).toBe('authenticated');

        answer.error(
          new HttpErrorResponse({ status: 401, error: { code: 'SESSION_ENDED', fieldErrors: [] } }),
        );

        await eventually(() => {
          expect(session.endReason()).toBe('ended');
        });
        expect(keeper.forget).toHaveBeenCalledOnce();
      });
    });

    it('forgets the session after signing out, and when the server has ended it', async () => {
      const session = TestBed.inject(Session);
      await session.settled;
      keeper.logout.mockReturnValue(of(undefined));
      await session.signOut();
      expect(keeper.forget).toHaveBeenCalledOnce();

      keeper.login.mockReturnValue(of(sessionOf(currentUser())));
      await session.signIn({ email: 'ioana@atelier-nord.test', password: 'a password' });
      session.end();

      expect(session.endReason()).toBe('ended');
      expect(keeper.forget).toHaveBeenCalledTimes(2);
    });
  });
});
