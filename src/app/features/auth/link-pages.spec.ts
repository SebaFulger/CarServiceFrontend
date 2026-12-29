import { Route } from '@angular/router';
import { screen, waitFor } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, currentUser, loseConnection, nextRequest, refuse } from '../../../testing/api';
import { address, openApp, textOf } from '../../../testing/open-app';
import { INVITATION } from '../../../testing/records';
import { routes } from '../../app.routes';

const AUTH = '/api/v1/auth';
const ME = '/api/v1/users/me';
const LOOKUP = `${AUTH}/invitations/lookup`;
const ACCEPT = `${AUTH}/invitations/accept`;
const PASSWORD = 'patru cuvinte la intamplare';

function press(user: UserEvent, name: string): Promise<void> {
  return user.click(screen.getByRole('button', { name }));
}

const LINKS = [
  {
    page: '/confirm-registration',
    url: `${AUTH}/register/confirm`,
    changed: 'account',
    done: 'Contul este gata',
    button: 'Creează contul',
    fill: async (user: UserEvent) => {
      await screen.findByRole('heading', { level: 1, name: 'Confirmă contul' });
      await press(user, 'Creează contul');
    },
    body: { token: 'token-1' },
    dead: /înregistrează service-ul din nou/,
    way: 'Înregistrează service-ul',
  },
  {
    page: '/confirm-email',
    url: `${AUTH}/email-change/confirm`,
    changed: 'email',
    done: 'Emailul este schimbat',
    button: 'Confirmă emailul',
    fill: async (user: UserEvent) => {
      await screen.findByRole('heading', { level: 1, name: 'Confirmă emailul nou' });
      await press(user, 'Confirmă emailul');
    },
    body: { token: 'token-1' },
    dead: /cere din nou schimbarea din pagina Cont/,
    way: 'Mergi la Cont',
  },
  {
    page: '/reset-password',
    url: `${AUTH}/password-reset/confirm`,
    changed: 'password',
    done: 'Parola este schimbată',
    button: 'Schimbă parola',
    fill: async (user: UserEvent) => {
      await user.type(await screen.findByLabelText('Parola nouă'), PASSWORD);
      await press(user, 'Schimbă parola');
    },
    body: { token: 'token-1', newPassword: PASSWORD },
    dead: /Cere altul/,
    way: 'Cere alt link',
  },
  {
    page: '/accept-invitation',
    url: ACCEPT,
    changed: 'account',
    done: 'Contul este gata',
    button: 'Creează contul',
    fill: async (user: UserEvent) => {
      await screen.findByRole('heading', { level: 1, name: 'Ai o invitație' });
      await press(user, 'Vezi invitația');
      (await nextRequest('POST', LOOKUP)).flush(INVITATION);
      await user.type(await screen.findByLabelText('Numele tău'), ' Elena  Pop');
      await user.type(screen.getByLabelText('Parolă'), PASSWORD);
      await press(user, 'Creează contul');
    },
    body: { token: 'token-1', fullName: 'Elena Pop', password: PASSWORD },
    dead: /să te invite din nou/,
    way: 'Intră în cont',
  },
] as const;

describe.each(LINKS)(
  'the link to $page',
  ({ page, url, changed, done, button, fill, body, dead, way }) => {
    it('does its work once and leads to signing in', async () => {
      const user = await openApp(`${page}#token-1`);
      await fill(user);
      const request = await nextRequest('POST', url);
      expect(bodyOf(request)).toEqual(body);
      request.flush(null, { status: 204, statusText: 'No Content' });

      await screen.findByRole('heading', { level: 1, name: 'Intră în cont' });
      expect(address()).toBe(`/sign-in?changed=${changed}`);
      expect(screen.getByRole('status')).toBeTruthy();
    });

    it('says what to do when it does not work any more', async () => {
      const user = await openApp(`${page}#token-1`);
      await fill(user);
      refuse(await nextRequest('POST', url), 404, 'LINK_NOT_VALID');

      const heading = await screen.findByRole('heading', {
        level: 1,
        name: 'Linkul nu mai este bun',
      });
      await waitFor(() => {
        expect(document.activeElement).toBe(heading);
      });
      expect(screen.getByText(dead)).toBeTruthy();
      expect(screen.getAllByRole('link', { name: way }).length).toBeGreaterThan(0);
    });

    it('can be tried again after a lost answer, and says how to read the next one', async () => {
      const user = await openApp(`${page}#token-1`);
      await fill(user);
      loseConnection(await nextRequest('POST', url));

      expect(textOf(await screen.findByRole('alert'))).toContain(
        'Dacă vezi că linkul nu mai este bun, a mers de prima dată.',
      );
      await press(user, button);
      expect(bodyOf(await nextRequest('POST', url))).toEqual(body);
    });

    it('leaves whoever is signed in here signed in', async () => {
      const user = await openApp(`${page}#token-1`, { as: 'OWNER' });
      await fill(user);
      (await nextRequest('POST', url)).flush(null);
      (await nextRequest('GET', ME)).flush(currentUser('OWNER'));

      expect(await screen.findByRole('heading', { level: 1, name: done })).toBeTruthy();
      expect(address()).toBe(page);
      expect(screen.getByRole('link', { name: 'Mergi la Cont' })).toBeTruthy();
    });
  },
);

describe('a link that has worked', () => {
  it('says so even when the page for signing in cannot be fetched', async () => {
    const signIn = routes.find(({ path }) => path === 'sign-in') as Required<Route>;
    vi.spyOn(signIn, 'loadComponent').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const user = await openApp('/confirm-registration#token-1');
    await screen.findByRole('heading', { level: 1, name: 'Confirmă contul' });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.spyOn(console, 'error').mockReturnValue();
    await press(user, 'Creează contul');
    (await nextRequest('POST', `${AUTH}/register/confirm`)).flush(null);

    expect(await screen.findByRole('heading', { level: 1, name: 'Contul este gata' })).toBeTruthy();
    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toContain('Verifică internetul');
    });
    expect(
      screen.getByText('Contul este creat. Intră cu emailul și parola pe care le-ai ales.'),
    ).toBeTruthy();
    await user.click(screen.getByRole('link', { name: 'Intră în cont' }));
    expect(await screen.findByLabelText('Email')).toBeTruthy();
  });
});

describe('ResetPassword', () => {
  it('leads to signing in when it was the password of the person who is signed in here', async () => {
    const user = await openApp('/reset-password#token-1', { as: 'MECHANIC' });
    await user.type(await screen.findByLabelText('Parola nouă'), PASSWORD);
    await press(user, 'Schimbă parola');
    (await nextRequest('POST', `${AUTH}/password-reset/confirm`)).flush(null);
    // A new password ends all sessions of its owner.
    refuse(await nextRequest('GET', ME), 401, 'UNAUTHENTICATED');
    refuse(await nextRequest('POST', `${AUTH}/refresh`), 401, 'SESSION_ENDED');

    expect(textOf(await screen.findByRole('status'))).toBe(
      'Parola este schimbată. Intră în cont cu cea nouă.',
    );
  });

  it('keeps the link when the password is one that thieves know', async () => {
    const user = await openApp('/reset-password#token-1');
    const password = await screen.findByLabelText('Parola nouă');
    await user.type(password, PASSWORD);
    await press(user, 'Schimbă parola');
    refuse(await nextRequest('POST', `${AUTH}/password-reset/confirm`), 400, 'VALIDATION_FAILED', {
      fields: { newPassword: 'BREACHED_PASSWORD' },
    });
    await screen.findByText(/apare în liste de parole furate/);

    await user.type(password, ' si alta');
    await press(user, 'Schimbă parola');

    expect(bodyOf(await nextRequest('POST', `${AUTH}/password-reset/confirm`))).toEqual({
      token: 'token-1',
      newPassword: `${PASSWORD} si alta`,
    });
  });
});

describe('AcceptInvitation', () => {
  it('shows who invites, to which address and with which role', async () => {
    const user = await openApp('/accept-invitation#token-1');
    await user.click(await screen.findByRole('button', { name: 'Vezi invitația' }));
    const lookup = await nextRequest('POST', LOOKUP);
    expect(bodyOf(lookup)).toEqual({ token: 'token-1' });
    lookup.flush(INVITATION);

    const heading = await screen.findByRole('heading', { name: 'Intră în echipa Atelier Nord' });
    await waitFor(() => {
      expect(document.activeElement).toBe(heading);
    });
    expect(screen.getAllByRole('definition').map(textOf)).toEqual([
      'elena@atelier-nord.test',
      'Mecanic',
    ]);
  });

  it('says so when the invitation cannot be fetched, and tries again', async () => {
    const user = await openApp('/accept-invitation#token-1');
    await user.click(await screen.findByRole('button', { name: 'Vezi invitația' }));
    loseConnection(await nextRequest('POST', LOOKUP));

    expect(textOf(await screen.findByRole('alert'))).toContain('Verifică internetul');
    await press(user, 'Vezi invitația');
    (await nextRequest('POST', LOOKUP)).flush(INVITATION);
    expect(await screen.findByLabelText('Numele tău')).toBeTruthy();
  });

  it('keeps what was typed when the address has got an account in the meantime', async () => {
    const user = await openApp('/accept-invitation#token-1');
    await user.click(await screen.findByRole('button', { name: 'Vezi invitația' }));
    (await nextRequest('POST', LOOKUP)).flush(INVITATION);
    await user.type(await screen.findByLabelText('Numele tău'), 'Elena Pop');
    await user.type(screen.getByLabelText('Parolă'), PASSWORD);
    await press(user, 'Creează contul');
    refuse(await nextRequest('POST', ACCEPT), 409, 'EMAIL_TAKEN');

    expect(textOf(await screen.findByRole('alert'))).toBe('Există deja un cont cu acest email.');
    expect(screen.getByLabelText<HTMLInputElement>('Numele tău').value).toBe('Elena Pop');
  });
});
