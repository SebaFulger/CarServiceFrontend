import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen } from '@testing-library/dom';
import {
  currentUser,
  loseConnection,
  nextRequest,
  queryOf,
  refuse,
  sessionOf,
} from '../../../testing/api';
import { address, openApp, textOf } from '../../../testing/open-app';
import { pageOf, RECORD, VEHICLE } from '../../../testing/records';

const VEHICLES = '/api/v1/vehicles';

function refresh(): Promise<TestRequest> {
  return nextRequest('POST', '/api/v1/auth/refresh');
}

/** Every way in which a refresh can fail while the session may still be alive. */
const FAILURES = [
  {
    failure: 'a CSRF cookie that a new one does not mend',
    fail: async () => {
      refuse(await refresh(), 403, 'CSRF_FAILED');
      (await nextRequest('GET', '/api/v1/auth/csrf')).flush(null);
      refuse(await refresh(), 403, 'CSRF_FAILED');
    },
    text: 'Pagina a stat deschisă prea mult. Reîncarc-o și încearcă din nou.',
  },
  {
    failure: 'too many requests',
    fail: async () => {
      refuse(await refresh(), 429, 'RATE_LIMITED', { headers: { 'Retry-After': '61' } });
    },
    text: 'Prea multe cereri într-un timp scurt. Încearcă din nou peste 2 minute.',
  },
  {
    failure: 'an error of the server',
    fail: async () => {
      refuse(await refresh(), 500, 'INTERNAL_ERROR');
    },
    text: 'Ceva nu a mers. Încearcă din nou. Cod eroare: request-1',
  },
  {
    failure: 'the page of a proxy',
    fail: async () => {
      (await refresh()).flush('<html></html>', { status: 502, statusText: 'Bad Gateway' });
    },
    text: 'Serverul nu răspunde acum. Încearcă din nou în câteva minute.',
  },
  {
    failure: 'no connection',
    fail: async () => {
      loseConnection(await refresh());
      loseConnection(await refresh());
    },
    text: 'Nu ajungem la server. Verifică internetul și încearcă din nou.',
  },
];

describe('a session that cannot be renewed', () => {
  it.each(FAILURES)('stays open after $failure and goes on later', async ({ fail, text }) => {
    const user = await openApp('/vehicles?q=dacia', { as: 'MECHANIC' });
    refuse(await nextRequest('GET', VEHICLES), 401, 'UNAUTHENTICATED');
    await fail();
    expect(textOf(await screen.findByRole('alert'))).toContain(text);

    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    refuse(await nextRequest('GET', VEHICLES), 401, 'UNAUTHENTICATED');
    (await refresh()).flush(sessionOf(currentUser('MECHANIC'), 'token-2'));
    const repeated = await nextRequest('GET', VEHICLES);
    expect(repeated.request.headers.get('Authorization')).toBe('Bearer token-2');
    repeated.flush(pageOf([VEHICLE]));

    expect(await screen.findByRole('table')).toBeTruthy();
    expect(address()).toBe('/vehicles?q=dacia');
  });

  it.each(FAILURES)('holds back the sign-in page after $failure', async ({ fail, text }) => {
    localStorage.setItem('carservice.session', 'open');
    document.cookie = 'XSRF-TOKEN=csrf-1; path=/';
    const user = await openApp('/sign-in');
    expect(textOf(screen.getByRole('status'))).toBe('Se încarcă…');
    await fail();
    expect(textOf(await screen.findByRole('alert'))).toContain(text);
    expect(screen.queryByLabelText('Email')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    refuse(await refresh(), 401, 'SESSION_ENDED');

    expect(await screen.findByLabelText('Email')).toBeTruthy();
    expect(screen.getByText('Sesiunea s-a încheiat. Intră din nou în cont.')).toBeTruthy();
  });

  it('asks nothing more for a page that was left during the refresh', async () => {
    const user = await openApp('/vehicles/vehicle-logan', { as: 'MECHANIC' });
    refuse(await nextRequest('GET', `${VEHICLES}/vehicle-logan`), 401, 'UNAUTHENTICATED');
    refuse(await nextRequest('GET', '/api/v1/service-records'), 401, 'UNAUTHENTICATED');
    const renewal = await refresh();

    await user.click(screen.getByRole('link', { name: 'Lucrări' }));
    refuse(await nextRequest('GET', '/api/v1/service-records'), 401, 'UNAUTHENTICATED');
    renewal.flush(sessionOf(currentUser('MECHANIC'), 'token-2'));

    const list = await nextRequest('GET', '/api/v1/service-records');
    expect(queryOf(list)).not.toHaveProperty('vehicleId');
    list.flush(pageOf([RECORD]));
    expect(await screen.findByRole('table')).toBeTruthy();
    TestBed.inject(HttpTestingController).verify();
  });
});
