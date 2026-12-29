import { screen, waitFor } from '@testing-library/dom';
import { bodyOf, loseConnection, nextRequest, refuse } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp, textOf } from '../../../testing/open-app';

const LOGOUT = '/api/v1/auth/logout';
const PASSWORD = '/api/v1/users/me/password';

describe('Account', () => {
  it('shows who is signed in', async () => {
    await openApp('/account', { as: 'READ_ONLY' });

    await screen.findByRole('heading', { name: 'Cont' });
    expect(screen.getAllByRole('definition').map(textOf)).toEqual([
      'Ioana Șerban',
      'ioana@atelier-nord.test',
      'Doar vizualizare',
    ]);
  });

  it('changes the language and the theme of this device', async () => {
    const user = await openApp('/account', { as: 'MECHANIC' });
    await user.click(await screen.findByRole('radio', { name: 'Întunecat' }));
    await waitFor(() => {
      expect(document.documentElement.dataset['theme']).toBe('dark');
    });

    await user.click(screen.getByRole('radio', { name: 'English' }));

    expect(await screen.findByRole('heading', { name: 'Account' })).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Dark' }).checked).toBe(true);
  });

  it('leads to the shop details on a phone, where the menu has no room for them', async () => {
    usePhone();
    await openApp('/account', { as: 'MECHANIC' });

    const shop = await screen.findByRole('link', { name: 'Date service' });
    expect(shop.getAttribute('href')).toBe('/shop');
    expect(screen.queryByRole('link', { name: 'Jurnal' })).toBeNull();
  });

  it('leads an owner with a phone to the log', async () => {
    usePhone();
    await openApp('/account', { as: 'OWNER' });

    const log = await screen.findByRole('link', { name: 'Jurnal' });
    expect(log.getAttribute('href')).toBe('/audit-log');
  });

  it('signs out', async () => {
    const user = await openApp('/account', { as: 'MECHANIC' });
    await user.click(await screen.findByRole('button', { name: 'Ieși din cont' }));
    expect(await screen.findByRole('button', { name: 'Se iese din cont…' })).toBeTruthy();
    (await nextRequest('POST', LOGOUT)).flush(null, { status: 204, statusText: 'Gone' });

    expect(await screen.findByRole('heading', { name: 'Intră în cont' })).toBeTruthy();
    expect(address()).toBe('/sign-in');
  });

  it('says so when signing out did not work', async () => {
    const user = await openApp('/account', { as: 'MECHANIC' });
    await user.click(await screen.findByRole('button', { name: 'Ieși din cont' }));
    loseConnection(await nextRequest('POST', LOGOUT));

    expect(textOf(await screen.findByRole('alert'))).toContain('Ești încă în cont.');
    expect(address()).toBe('/account');
  });
});

describe('PasswordForm', () => {
  async function fillIn(next = 'patru cuvinte la intamplare') {
    const user = await openApp('/account/password', { as: 'READ_ONLY' });
    await user.type(await screen.findByLabelText('Parola actuală'), 'parola de acum');
    await user.type(screen.getByLabelText('Parola nouă'), next);
    await user.click(screen.getByRole('button', { name: 'Schimbă parola' }));
    return user;
  }

  it('changes the password and says what happens on other devices', async () => {
    await fillIn();

    const change = await nextRequest('PUT', PASSWORD);
    expect(bodyOf(change)).toEqual({
      currentPassword: 'parola de acum',
      newPassword: 'patru cuvinte la intamplare',
    });
    change.flush(null, { status: 204, statusText: 'Changed' });

    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toContain('Parola este schimbată.');
    });
    expect(address()).toBe('/account');
  });

  it('points at a wrong current password', async () => {
    await fillIn();
    refuse(await nextRequest('PUT', PASSWORD), 400, 'VALIDATION_FAILED', {
      fields: { currentPassword: 'INCORRECT_PASSWORD' },
    });

    expect(await screen.findByText('Parola actuală nu este corectă.')).toBeTruthy();
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('Parola actuală'));
    });
  });

  it('refuses a new password that is known to thieves', async () => {
    await fillIn();
    refuse(await nextRequest('PUT', PASSWORD), 400, 'VALIDATION_FAILED', {
      fields: { newPassword: 'BREACHED_PASSWORD' },
    });

    expect(await screen.findByText(/apare în liste de parole furate/)).toBeTruthy();
  });

  it('says how long to wait after too many attempts', async () => {
    await fillIn();
    refuse(await nextRequest('PUT', PASSWORD), 429, 'TOO_MANY_ATTEMPTS', {
      headers: { 'Retry-After': '840' },
    });

    expect(textOf(await screen.findByRole('alert'))).toContain('14 minute');
  });

  it('asks for a password that is long enough before it sends anything', async () => {
    await fillIn('scurta');

    expect(await screen.findByText('Folosește cel puțin 12 caractere.')).toBeTruthy();
  });
});
