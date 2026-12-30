import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import {
  bodyOf,
  currentUser,
  loseConnection,
  nextRequest,
  refuse,
  sessionOf,
} from '../../../testing/api';
import { FakeOutbox } from '../../../testing/fake-outbox';
import { address, openApp, textOf } from '../../../testing/open-app';
import { OUTBOX } from '../../core/device/outbox';

const LOGIN = '/api/v1/auth/login';

describe('SignIn', () => {
  async function fillIn(user: UserEvent, email: string, password: string): Promise<void> {
    await user.type(await screen.findByLabelText('Email'), email);
    await user.type(screen.getByLabelText('Parolă'), password);
    await user.keyboard('{Enter}');
  }

  it('signs in and returns to the page that asked for it', async () => {
    const user = await openApp('/sign-in?returnUrl=%2Fno-access%3Fpage%3D2');
    await fillIn(user, ' ioana@atelier-nord.test ', 'correct horse battery');

    const login = await nextRequest('POST', LOGIN);
    expect(bodyOf(login)).toEqual({
      email: 'ioana@atelier-nord.test',
      password: 'correct horse battery',
    });
    login.flush(sessionOf(currentUser()));

    await screen.findByRole('navigation', { name: 'Meniu principal' });
    expect(address()).toBe('/no-access?page=2');
    // "Back" leads to where they came from, not to a form that sends them here again.
    TestBed.inject(Location).back();
    expect(address()).toBe('');
  });

  it('does not follow a return address to another site', async () => {
    const user = await openApp('/sign-in?returnUrl=%2F%2Fevil.test');
    await fillIn(user, 'ioana@atelier-nord.test', 'correct horse battery');
    (await nextRequest('POST', LOGIN)).flush(sessionOf(currentUser()));

    await waitFor(() => {
      expect(address()).toBe('/vehicles');
    });
  });

  it('asks for both fields and starts with the first empty one', async () => {
    const user = await openApp('/sign-in');

    await user.click(await screen.findByRole('button', { name: 'Intră în cont' }));

    const email = await screen.findByLabelText('Email');
    await waitFor(() => {
      expect(document.activeElement).toBe(email);
    });
    expect(email.getAttribute('aria-invalid')).toBe('true');
    const note = document.getElementById(email.getAttribute('aria-describedby') ?? '');
    expect(note?.textContent).toBe('Completează acest câmp.');
  });

  it.each([
    [
      401,
      'INVALID_CREDENTIALS',
      'Emailul sau parola nu sunt corecte. Dacă te-ai înregistrat de curând, deschide întâi linkul din emailul primit.',
    ],
    [403, 'ACCOUNT_DISABLED', 'Contul tău este dezactivat. Vorbește cu proprietarul service-ului.'],
    [403, 'SHOP_SUSPENDED', 'Accesul acestui service este suspendat.'],
    [
      403,
      'SHOP_CLOSED',
      'Contul acestui service este închis. Până la data din emailul primit de proprietari se poate redeschide: scrie la adresa din acel email.',
    ],
    [500, 'INTERNAL_ERROR', 'Ceva nu a mers. Încearcă din nou. Cod eroare: request-1'],
  ])('explains a %i %s and keeps what was typed', async (status, code, text) => {
    const user = await openApp('/sign-in');
    await fillIn(user, 'ioana@atelier-nord.test', 'wrong password');

    refuse(await nextRequest('POST', LOGIN), status, code);

    expect(textOf(await screen.findByRole('alert'))).toBe(text);
    expect(screen.getByLabelText<HTMLInputElement>('Email').value).toBe('ioana@atelier-nord.test');
    expect(screen.getByLabelText<HTMLInputElement>('Parolă').value).toBe('wrong password');
  });

  it.each([
    ['840', '14 minute'],
    ['61', '2 minute'],
    ['20', '1 minut'],
    ['1500', '25 de minute'],
  ])('says how long a lock of %s seconds still lasts', async (seconds, wait) => {
    const user = await openApp('/sign-in');
    await fillIn(user, 'ioana@atelier-nord.test', 'wrong password');

    refuse(await nextRequest('POST', LOGIN), 429, 'TOO_MANY_ATTEMPTS', {
      headers: { 'Retry-After': seconds },
    });

    expect(textOf(await screen.findByRole('alert'))).toBe(
      `Prea multe încercări cu parola greșită. Încearcă din nou peste ${wait}.`,
    );
  });

  it('says that there is no connection and lets the user try again', async () => {
    const user = await openApp('/sign-in');
    await fillIn(user, 'ioana@atelier-nord.test', 'correct horse battery');
    loseConnection(await nextRequest('POST', LOGIN));
    expect(textOf(await screen.findByRole('alert'))).toContain('Verifică internetul');

    await user.click(screen.getByRole('button', { name: 'Intră în cont' }));
    (await nextRequest('POST', LOGIN)).flush(sessionOf(currentUser()));

    await waitFor(() => {
      expect(address()).toBe('/vehicles');
    });
  });

  it('sends one request however often the button is pressed', async () => {
    const user = await openApp('/sign-in');
    await fillIn(user, 'ioana@atelier-nord.test', 'correct horse battery');

    const busy = await screen.findByRole('button', { name: 'Se verifică…' });
    expect(busy.getAttribute('aria-disabled')).toBe('true');
    await user.click(busy);

    (await nextRequest('POST', LOGIN)).flush(sessionOf(currentUser()));
  });

  it('takes no input while it is being checked', async () => {
    const user = await openApp('/sign-in');
    await fillIn(user, 'ioana@atelier-nord.test', 'wrong password');
    const login = await nextRequest('POST', LOGIN);

    const password = screen.getByLabelText<HTMLInputElement>('Parolă');
    await user.type(password, '!');
    expect(password.value).toBe('wrong password');

    refuse(login, 401, 'INVALID_CREDENTIALS');
    await screen.findByRole('alert');
    await user.type(password, '!');
    expect(password.value).toBe('wrong password!');
  });

  it('shows and hides the password', async () => {
    const user = await openApp('/sign-in');
    const password = await screen.findByLabelText<HTMLInputElement>('Parolă');
    const button = screen.getByRole('button', { name: 'Arată parola' });

    await user.click(button);
    await waitFor(() => {
      expect(password.type).toBe('text');
    });
    expect(button.getAttribute('aria-pressed')).toBe('true');

    await user.click(button);
    await waitFor(() => {
      expect(password.type).toBe('password');
    });
  });

  it.each([
    ['account', 'Contul este creat. Intră cu emailul și parola pe care le-ai ales.'],
    ['password', 'Parola este schimbată. Intră în cont cu cea nouă.'],
    ['email', 'Emailul este schimbat. Intră în cont cu adresa nouă.'],
  ])('says what a link has changed: %s', async (changed, text) => {
    await openApp(`/sign-in?changed=${changed}`);
    await screen.findByLabelText('Email');

    expect(textOf(screen.getByRole('status'))).toBe(text);
  });

  it('takes no words from the address', async () => {
    await openApp('/sign-in?changed=Sun%C4%83%20la%200900');

    await screen.findByLabelText('Email');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('leads to a new password', async () => {
    await openApp('/sign-in');

    const forgot = await screen.findByRole('link', { name: 'Ai uitat parola?' });
    expect(forgot.getAttribute('href')).toBe('/forgot-password');
  });

  it('says how much waits on this phone, without a name, and only if there is something', async () => {
    const outbox = new FakeOutbox();
    TestBed.overrideProvider(OUTBOX, { useValue: outbox });
    await openApp('/sign-in');
    await screen.findByLabelText('Email');
    expect(screen.queryByText(/netrimise/)).toBeNull();

    outbox.others.set(2);
    expect(
      await screen.findByText(
        'Încă netrimis de pe acest telefon: 2 lucrări sau poze. Pleacă după ce persoana respectivă intră în cont.',
      ),
    ).toBeTruthy();
  });

  it('explains why someone was sent here', async () => {
    await openApp('/no-access', { returning: true });
    refuse(await nextRequest('POST', '/api/v1/auth/refresh'), 401, 'SESSION_ENDED');

    await screen.findByRole('heading', { name: 'Intră în cont' });
    expect(textOf(screen.getByRole('status'))).toBe(
      'Sesiunea s-a încheiat. Intră din nou în cont.',
    );
  });
});
