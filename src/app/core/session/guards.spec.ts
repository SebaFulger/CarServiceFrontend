import { screen, waitFor } from '@testing-library/dom';
import { currentUser, nextRequest, refuse, sessionOf } from '../../../testing/api';
import { address, openApp } from '../../../testing/open-app';

const REFRESH = '/api/v1/auth/refresh';

/** Which page is open to whom is checked for every route in `app.routes.spec.ts`. */
describe('route guards', () => {
  it('wait for the session to be restored before they decide', async () => {
    await openApp('/service-records', { returning: true });
    const refresh = await nextRequest('POST', REFRESH);
    // Long enough for a guard that does not wait. It would send them to sign in, and from there to the vehicles.
    await new Promise((decided) => setTimeout(decided, 50));
    refresh.flush(sessionOf(currentUser('READ_ONLY')));

    await screen.findByRole('heading', { name: 'Lucrări' });
    expect(address()).toBe('/service-records');
  });

  it('send someone whose session has ended to sign in, without what they searched for', async () => {
    await openApp('/vehicles?q=turcanu&sort=YEAR&page=2', { returning: true });
    refuse(await nextRequest('POST', REFRESH), 401, 'SESSION_ENDED');

    // Someone else may sign in next.
    await waitFor(() => {
      expect(address()).toBe('/sign-in?returnUrl=%2Fvehicles%3Fsort%3DYEAR');
    });
  });
});
