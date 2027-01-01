import { nextRequest, sessionOf, currentUser } from '../../../testing/api';
import { openApp } from '../../../testing/open-app';

describe('timeoutInterceptor', () => {
  it('waits 12 seconds, so that a repeated refresh still counts within its 30', async () => {
    await openApp('/vehicles', { returning: true });

    const refresh = await nextRequest('POST', '/api/v1/auth/refresh');
    refresh.flush(sessionOf(currentUser()));
    const list = await nextRequest('GET', '/api/v1/vehicles');

    expect([refresh, list].map(({ request }) => request.timeout)).toEqual([12_000, 12_000]);
  });
});
