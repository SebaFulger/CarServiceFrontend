import { screen, waitFor } from '@testing-library/dom';
import { currentUser, loseConnection, nextRequest, refuse, sessionOf } from '../testing/api';
import { address, openApp } from '../testing/open-app';

const REFRESH = '/api/v1/auth/refresh';

describe('App', () => {
  beforeEach(() => {
    localStorage.setItem('carservice.session', 'open');
    document.cookie = 'XSRF-TOKEN=csrf-1; path=/';
  });

  it('says that the server cannot be reached and goes on once it can', async () => {
    const user = await openApp('/no-access');
    loseConnection(await nextRequest('POST', REFRESH));
    loseConnection(await nextRequest('POST', REFRESH));

    await screen.findByRole('heading', { name: 'Nu ne putem conecta' }, { timeout: 3000 });
    expect(screen.getByRole('alert').textContent).toContain('Verifică internetul');
    expect(address()).toBe('/no-access');

    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('POST', REFRESH)).flush(sessionOf(currentUser('MECHANIC')));

    await screen.findByRole('heading', { name: 'Nu ai acces aici' });
  });

  it('shows nobody a page that was not found without a way out', async () => {
    localStorage.clear();
    await openApp('/vehicle/42');

    await screen.findByRole('heading', { name: 'Pagina nu există' });
    expect(screen.getByRole('link', { name: 'Mergi la prima pagină' })).toBeTruthy();
  });

  it('sends a person whose session has ended to sign in', async () => {
    await openApp('/no-access');
    refuse(await nextRequest('POST', REFRESH), 401, 'SESSION_ENDED');

    await waitFor(() => {
      expect(address()).toBe('/sign-in?returnUrl=%2Fno-access');
    });
  });
});
