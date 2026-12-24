import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { waitFor } from '@testing-library/dom';
import { firstValueFrom } from 'rxjs';
import { currentUser, loseConnection, nextRequest, refuse, sessionOf } from '../../../testing/api';
import { appConfig } from '../../app.config';
import { AppRestart } from '../layout/app-restart';
import { Session } from './session';

const REFRESH = '/api/v1/auth/refresh';

describe('sessionInterceptor', () => {
  let session: Session;
  let http: HttpClient;

  beforeEach(async () => {
    localStorage.setItem('carservice.session', 'open');
    document.cookie = 'XSRF-TOKEN=csrf-1; path=/';
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, provideHttpClientTesting()],
    });
    session = TestBed.inject(Session);
    http = TestBed.inject(HttpClient);
    (await nextRequest('POST', REFRESH)).flush(sessionOf(currentUser('MECHANIC')));
    await session.settled;
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(HttpTestingController).verify();
  });

  function get(url: string): Promise<unknown> {
    return firstValueFrom(http.get(url));
  }

  it('sends the access token to our API and to nobody else', async () => {
    void get('/api/v1/vehicles');
    void get('https://maps.test/api/v1/vehicles');
    void get('/api/v1/auth/csrf');

    const ours = await nextRequest('GET', '/api/v1/vehicles');
    const foreign = await nextRequest('GET', 'https://maps.test/api/v1/vehicles');
    const auth = await nextRequest('GET', '/api/v1/auth/csrf');

    expect(ours.request.headers.get('Authorization')).toBe('Bearer token-1');
    expect(foreign.request.headers.has('Authorization')).toBe(false);
    expect(auth.request.headers.has('Authorization')).toBe(false);
    [ours, foreign, auth].forEach((request) => {
      request.flush({});
    });
  });

  it('does not repeat a request in the name of someone who has signed in since', async () => {
    const restart = vi
      .spyOn(TestBed.inject(AppRestart), 'here')
      .mockImplementation(() => undefined);
    void get('/api/v1/vehicles');
    refuse(await nextRequest('GET', '/api/v1/vehicles'), 401, 'UNAUTHENTICATED');

    const vlad = { ...currentUser(), id: 'user-vlad' };
    (await nextRequest('POST', REFRESH)).flush(sessionOf(vlad, 'token-of-vlad'));

    await waitFor(() => {
      expect(restart).toHaveBeenCalledOnce();
    });
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.inject(HttpTestingController).expectNone('/api/v1/vehicles');
  });

  it('does not repeat a request for the next person who signs in on the same page', async () => {
    void get('/api/v1/vehicles').catch(() => undefined);
    const slow = await nextRequest('GET', '/api/v1/vehicles');
    const leaving = session.signOut();
    (await nextRequest('POST', '/api/v1/auth/logout')).flush(null);
    await leaving;
    const arriving = session.signIn({ email: 'vlad@alt-atelier.test', password: 'parola' });
    const vlad = { ...currentUser(), id: 'user-vlad' };
    (await nextRequest('POST', '/api/v1/auth/login')).flush(sessionOf(vlad, 'token-of-vlad'));
    await arriving;

    refuse(slow, 401, 'UNAUTHENTICATED');

    await new Promise((resolve) => setTimeout(resolve));
    TestBed.inject(HttpTestingController).expectNone('/api/v1/vehicles');
  });

  it('refreshes once for several refused requests and repeats each of them', async () => {
    const answers = [get('/api/v1/vehicles'), get('/api/v1/shop'), get('/api/v1/service-records')];
    refuse(await nextRequest('GET', '/api/v1/vehicles'), 401, 'UNAUTHENTICATED');
    refuse(await nextRequest('GET', '/api/v1/shop'), 401, 'UNAUTHENTICATED');

    const refresh = await nextRequest('POST', REFRESH);
    refuse(await nextRequest('GET', '/api/v1/service-records'), 401, 'UNAUTHENTICATED');
    expect(refresh.request.headers.has('Authorization')).toBe(false);
    refresh.flush(sessionOf(currentUser('MECHANIC'), 'token-2'));

    for (const path of ['/api/v1/vehicles', '/api/v1/shop', '/api/v1/service-records']) {
      const repeated = await nextRequest('GET', path);
      expect(repeated.request.headers.get('Authorization')).toBe('Bearer token-2');
      repeated.flush({ path });
    }
    expect(await Promise.all(answers)).toEqual([
      { path: '/api/v1/vehicles' },
      { path: '/api/v1/shop' },
      { path: '/api/v1/service-records' },
    ]);
  });

  it('does not refresh again for an answer that arrives after the refresh', async () => {
    const [first, late] = [get('/api/v1/vehicles'), get('/api/v1/shop')];
    const lateRequest = await nextRequest('GET', '/api/v1/shop');
    refuse(await nextRequest('GET', '/api/v1/vehicles'), 401, 'UNAUTHENTICATED');
    (await nextRequest('POST', REFRESH)).flush(sessionOf(currentUser('MECHANIC'), 'token-2'));
    (await nextRequest('GET', '/api/v1/vehicles')).flush('first');

    refuse(lateRequest, 401, 'UNAUTHENTICATED');
    (await nextRequest('GET', '/api/v1/shop')).flush('late');

    expect(await Promise.all([first, late])).toEqual(['first', 'late']);
  });

  it('ends the session when the refresh is refused', async () => {
    const answers = Promise.allSettled([get('/api/v1/vehicles'), get('/api/v1/shop')]);
    refuse(await nextRequest('GET', '/api/v1/vehicles'), 401, 'UNAUTHENTICATED');
    refuse(await nextRequest('GET', '/api/v1/shop'), 401, 'UNAUTHENTICATED');

    refuse(await nextRequest('POST', REFRESH), 401, 'SESSION_ENDED');

    expect((await answers).map((answer) => answer.status)).toEqual(['rejected', 'rejected']);
    expect(session.status()).toBe('anonymous');
    expect(session.endReason()).toBe('ended');
  });

  it('ends the session when the server refuses the new token as well', async () => {
    const answer = get('/api/v1/vehicles');
    refuse(await nextRequest('GET', '/api/v1/vehicles'), 401, 'UNAUTHENTICATED');
    (await nextRequest('POST', REFRESH)).flush(sessionOf(currentUser('MECHANIC'), 'token-2'));

    refuse(await nextRequest('GET', '/api/v1/vehicles'), 401, 'UNAUTHENTICATED');

    await expect(answer).rejects.toMatchObject({ status: 401 });
    expect(session.status()).toBe('anonymous');
  });

  it('keeps the session when the network fails during the refresh', async () => {
    vi.useFakeTimers();
    const answer = get('/api/v1/vehicles');
    const outcome = expect(answer).rejects.toMatchObject({ status: 0 });
    refuse(await nextRequest('GET', '/api/v1/vehicles'), 401, 'UNAUTHENTICATED');

    loseConnection(await nextRequest('POST', REFRESH));
    loseConnection(await nextRequest('POST', REFRESH));

    await outcome;
    expect(session.status()).toBe('authenticated');
  });

  it('reads the role again after a refusal, because an owner may have changed it', async () => {
    const answer = get('/api/v1/vehicles');
    refuse(await nextRequest('GET', '/api/v1/vehicles'), 403, 'FORBIDDEN');
    (await nextRequest('GET', '/api/v1/users/me')).flush(currentUser('READ_ONLY'));

    await expect(answer).rejects.toMatchObject({ status: 403 });
    await waitFor(() => {
      expect(session.canEdit()).toBe(false);
    });
  });

  it('does not ask for the role over and over when that is refused too', async () => {
    const answer = get('/api/v1/users/me');
    refuse(await nextRequest('GET', '/api/v1/users/me'), 403, 'FORBIDDEN');

    await expect(answer).rejects.toMatchObject({ status: 403 });
    TestBed.inject(HttpTestingController).expectNone('/api/v1/users/me');
  });
});
