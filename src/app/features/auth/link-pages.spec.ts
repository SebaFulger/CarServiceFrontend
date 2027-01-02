import { Route } from '@angular/router';
import { screen, waitFor } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, currentUser, loseConnection, nextRequest, refuse } from '../../../testing/api';
import { address, mistakeIn, openApp, textOf } from '../../../testing/open-app';
import { INVITATION } from '../../../testing/records';
import { routes } from '../../app.routes';
import { RegistrationPreview } from '../../core/api/models';

const AUTH = '/api/v1/auth';
const ME = '/api/v1/users/me';
const REGISTRATION = `${AUTH}/register/lookup`;
const CREATE = `${AUTH}/register/confirm`;
const LOOKUP = `${AUTH}/invitations/lookup`;
const ACCEPT = `${AUTH}/invitations/accept`;
const EMAIL_LOOKUP = `${AUTH}/email-change/lookup`;
const EMAIL_CHANGE = `${AUTH}/email-change/confirm`;
const PASSWORD_OF_ACCOUNT = 'Parola contului tău din acest service';
const PASSWORD = 'patru cuvinte la intamplare';

function press(user: UserEvent, name: string): Promise<void> {
  return user.click(screen.getByRole('button', { name }));
}

/** Goes behind the link of a registration and fills in everything but the password. */
async function openRegistration(
  user: UserEvent,
  changes: Partial<RegistrationPreview> = {},
): Promise<void> {
  await user.click(await screen.findByRole('button', { name: 'Continuă' }));
  (await nextRequest('POST', REGISTRATION)).flush({ email: 'ioana@atelier-nord.test', ...changes });
  await user.type(await screen.findByLabelText('Numele service-ului'), 'Atelier  Nord ');
  await user.type(screen.getByLabelText('Numele tău'), 'Ioana Șerban');
}

/** Goes behind the link that confirms another email. */
async function openEmailChange(user: UserEvent): Promise<void> {
  await user.click(await screen.findByRole('button', { name: 'Continuă' }));
  (await nextRequest('POST', EMAIL_LOOKUP)).flush({ shopName: 'Atelier Nord' });
  await screen.findByLabelText(PASSWORD_OF_ACCOUNT);
}

const LINKS = [
  {
    page: '/confirm-registration',
    url: CREATE,
    changed: 'account',
    done: 'Contul este gata',
    button: 'Creează contul',
    fill: async (user: UserEvent) => {
      await screen.findByRole('heading', { level: 1, name: 'Termină înregistrarea' });
      await openRegistration(user);
      await user.type(screen.getByLabelText('Parolă'), PASSWORD);
      await press(user, 'Creează contul');
    },
    body: {
      token: 'token-1',
      shopName: 'Atelier Nord',
      fullName: 'Ioana Șerban',
      password: PASSWORD,
      language: 'RO',
    },
    dead: /înregistrează service-ul din nou/,
    way: 'Înregistrează service-ul',
  },
  {
    page: '/confirm-email',
    url: EMAIL_CHANGE,
    changed: 'email',
    done: 'Emailul este schimbat',
    button: 'Confirmă emailul',
    fill: async (user: UserEvent) => {
      await openEmailChange(user);
      await user.type(screen.getByLabelText(PASSWORD_OF_ACCOUNT), PASSWORD);
      await press(user, 'Confirmă emailul');
    },
    body: { token: 'token-1', password: PASSWORD },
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
    await openRegistration(user);
    await user.type(screen.getByLabelText('Parolă'), PASSWORD);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.spyOn(console, 'error').mockReturnValue();
    await press(user, 'Creează contul');
    (await nextRequest('POST', CREATE)).flush(null);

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

describe('ConfirmRegistration', () => {
  it('asks only after a click whose address it is, and gives it to the password manager', async () => {
    const user = await openApp('/confirm-registration#token-1');
    await user.click(await screen.findByRole('button', { name: 'Continuă' }));
    const lookup = await nextRequest('POST', REGISTRATION);
    expect(bodyOf(lookup)).toEqual({ token: 'token-1' });
    lookup.flush({ email: 'ioana@atelier-nord.test' });

    const heading = await screen.findByRole('heading', { name: 'Creează cont pentru service' });
    await waitFor(() => {
      expect(document.activeElement).toBe(heading);
    });
    expect(screen.getByRole('definition').textContent).toBe('ioana@atelier-nord.test');
    const username = document.querySelector<HTMLInputElement>('input[autocomplete=username]');
    expect(username?.value).toBe('ioana@atelier-nord.test');
    // Whoever asked for the link has left nothing behind.
    expect(screen.getAllByRole<HTMLInputElement>('textbox').map(({ value }) => value)).toEqual([
      '',
      '',
    ]);
  });

  it('says so at once when another link has been used in the meantime', async () => {
    const user = await openApp('/confirm-registration#token-1');
    await user.click(await screen.findByRole('button', { name: 'Continuă' }));
    refuse(await nextRequest('POST', REGISTRATION), 404, 'LINK_NOT_VALID');

    expect(await screen.findByRole('heading', { name: 'Linkul nu mai este bun' })).toBeTruthy();
    expect(screen.getByText(/cu acest link sau cu altul, poți intra/)).toBeTruthy();
  });

  it('says that the link works later, while no new shops are taken', async () => {
    const user = await openApp('/confirm-registration#token-1');
    await user.click(await screen.findByRole('button', { name: 'Continuă' }));
    refuse(await nextRequest('POST', REGISTRATION), 403, 'REGISTRATION_CLOSED');

    expect(textOf(await screen.findByRole('alert'))).toContain('Un link primit deja merge atunci');
    await user.click(screen.getByRole('button', { name: 'Continuă' }));
    (await nextRequest('POST', REGISTRATION)).flush({ email: 'ioana@atelier-nord.test' });
    expect(await screen.findByLabelText('Numele service-ului')).toBeTruthy();
  });

  it('makes no shop before its owner has ticked the terms, and says which ones', async () => {
    const user = await openApp('/confirm-registration#token-1');
    await openRegistration(user, { termsVersion: '2027-02-01' });
    await user.type(screen.getByLabelText('Parolă'), PASSWORD);
    const tick = screen.getByRole<HTMLInputElement>('checkbox', {
      name: 'Accept termenii de utilizare și acordul de prelucrare a datelor, în numele service-ului.',
    });
    expect(tick.checked).toBe(false);
    await press(user, 'Creează contul');

    await waitFor(() => {
      expect(mistakeIn(tick)).toMatch(/^Citește cele două texte și bifează aici/);
    });
    expect(document.activeElement).toBe(tick);
    await user.click(screen.getByText(/^Accept termenii/, { selector: 'span' }));
    await press(user, 'Creează contul');
    expect(bodyOf(await nextRequest('POST', CREATE))).toMatchObject({
      acceptedTerms: '2027-02-01',
    });
  });

  it('asks for nothing while the terms are a draft, and only links to them', async () => {
    const user = await openApp('/confirm-registration#token-1');
    await openRegistration(user);

    expect(screen.queryByRole('checkbox')).toBeNull();
    // What is typed here would be gone with the page.
    for (const terms of screen.getAllByRole('link', { name: /^Termeni de utilizare/ })) {
      expect(terms.getAttribute('target')).toBe('_blank');
      expect(terms.getAttribute('href')).toBe(`${location.origin}/terms?lang=ro`);
    }
  });

  it('begins the shop in the language on the screen', async () => {
    const user = await openApp('/confirm-registration#token-1', { language: 'en' });
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    (await nextRequest('POST', REGISTRATION)).flush({ email: 'ioana@atelier-nord.test' });
    await user.type(await screen.findByLabelText('Shop name'), 'North Garage');
    await user.type(screen.getByLabelText('Your name'), 'Ioana Șerban');
    await user.type(screen.getByLabelText('Password'), PASSWORD);
    await press(user, 'Create account');

    expect(bodyOf(await nextRequest('POST', CREATE))).toMatchObject({ language: 'EN' });
  });

  it.each([
    ['prea scurta', 'Folosește cel puțin 12 caractere.'],
    // Counted in bytes, as the server does.
    ['ș'.repeat(37), 'Parola este prea lungă. Scurteaz-o puțin.'],
  ])('refuses the password "%s" before it is sent', async (password, text) => {
    const user = await openApp('/confirm-registration#token-1');
    await openRegistration(user);
    expect(screen.getByText(/Cel puțin 12 caractere/)).toBeTruthy();
    await user.type(screen.getByLabelText('Parolă'), password);
    await press(user, 'Creează contul');

    expect(await screen.findByText(text)).toBeTruthy();
  });

  it('keeps everything when the password is one that thieves know', async () => {
    const user = await openApp('/confirm-registration#token-1');
    await openRegistration(user);
    const password = screen.getByLabelText('Parolă');
    await user.type(password, PASSWORD);
    await press(user, 'Creează contul');
    refuse(await nextRequest('POST', CREATE), 400, 'VALIDATION_FAILED', {
      fields: { password: 'BREACHED_PASSWORD' },
    });

    expect(await screen.findByText(/apare în liste de parole furate/)).toBeTruthy();
    await waitFor(() => {
      expect(document.activeElement).toBe(password);
    });
    expect(screen.getByLabelText<HTMLInputElement>('Numele service-ului').value).toBe(
      'Atelier  Nord ',
    );
  });
});

describe('ConfirmEmail', () => {
  it('says whose account it is about before it asks for the password', async () => {
    const user = await openApp('/confirm-email#token-1');
    await screen.findByRole('heading', { level: 1, name: 'Confirmă emailul nou' });
    expect(screen.queryByLabelText(PASSWORD_OF_ACCOUNT)).toBeNull();
    await openEmailChange(user);

    expect(screen.getByRole('definition').textContent).toBe('Atelier Nord');
    expect(
      screen.getByText(
        'Nu îți creezi un cont aici. Dacă nu lucrezi în acest service, nu face nimic.',
      ),
    ).toBeTruthy();
    const password = screen.getByLabelText(PASSWORD_OF_ACCOUNT);
    expect(password.getAttribute('autocomplete')).toBe('current-password');
  });

  it('says that the link is dead before anyone types a password', async () => {
    const user = await openApp('/confirm-email#token-1');
    await user.click(await screen.findByRole('button', { name: 'Continuă' }));
    refuse(await nextRequest('POST', EMAIL_LOOKUP), 404, 'LINK_NOT_VALID');

    expect(await screen.findByRole('heading', { name: 'Linkul nu mai este bun' })).toBeTruthy();
  });

  it('stays open after a wrong password, and works with the right one', async () => {
    const user = await openApp('/confirm-email#token-1');
    await openEmailChange(user);
    const password = screen.getByLabelText(PASSWORD_OF_ACCOUNT);
    await user.type(password, 'alta parola');
    await press(user, 'Confirmă emailul');
    refuse(await nextRequest('POST', EMAIL_CHANGE), 400, 'VALIDATION_FAILED', {
      fields: { password: 'INCORRECT_PASSWORD' },
    });

    await waitFor(() => {
      expect(mistakeIn(password)).toBe('Parola nu este corectă.');
    });
    await user.clear(password);
    await user.type(password, PASSWORD);
    await press(user, 'Confirmă emailul');
    expect(bodyOf(await nextRequest('POST', EMAIL_CHANGE))).toEqual({
      token: 'token-1',
      password: PASSWORD,
    });
  });

  it('says how long to wait after too many wrong ones', async () => {
    const user = await openApp('/confirm-email#token-1');
    await openEmailChange(user);
    await user.type(screen.getByLabelText(PASSWORD_OF_ACCOUNT), PASSWORD);
    await press(user, 'Confirmă emailul');
    refuse(await nextRequest('POST', EMAIL_CHANGE), 429, 'TOO_MANY_ATTEMPTS', {
      headers: { 'Retry-After': '900' },
    });

    expect(textOf(await screen.findByRole('alert'))).toContain('peste 15 minute');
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
