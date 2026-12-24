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
import { address, openApp, textOf } from '../../../testing/open-app';

const REGISTER = '/api/v1/auth/register';
const LOGIN = '/api/v1/auth/login';

describe('Register', () => {
  async function fillIn(user: UserEvent, password = 'correct horse battery'): Promise<void> {
    await user.type(await screen.findByLabelText('Numele service-ului'), 'Atelier Nord');
    await user.type(screen.getByLabelText('Numele tău'), 'Ioana  Șerban ');
    await user.type(screen.getByLabelText('Email'), 'ioana@atelier-nord.test');
    await user.type(screen.getByLabelText('Parolă'), password);
  }

  async function send(user: UserEvent): Promise<void> {
    await user.click(screen.getByRole('button', { name: 'Creează contul' }));
  }

  it('creates the shop, signs in and opens the vehicles', async () => {
    const user = await openApp('/register');
    await fillIn(user);
    await send(user);

    const register = await nextRequest('POST', REGISTER);
    expect(bodyOf(register)).toEqual({
      shopName: 'Atelier Nord',
      fullName: 'Ioana Șerban',
      email: 'ioana@atelier-nord.test',
      password: 'correct horse battery',
    });
    register.flush({ shopId: 'shop-nord', userId: 'user-ioana' });
    const login = await nextRequest('POST', LOGIN);
    expect(bodyOf(login)).toEqual({
      email: 'ioana@atelier-nord.test',
      password: 'correct horse battery',
    });
    login.flush(sessionOf(currentUser()));

    await waitFor(() => {
      expect(address()).toBe('/vehicles');
    });
  });

  it('explains the password before anything is sent', async () => {
    const user = await openApp('/register');
    expect(await screen.findByText(/Cel puțin 12 caractere/)).toBeTruthy();
    await fillIn(user, 'prea scurta');
    await send(user);

    expect(await screen.findByText('Folosește cel puțin 12 caractere.')).toBeTruthy();
  });

  it('counts a password in bytes, as the server does', async () => {
    const user = await openApp('/register');
    await fillIn(user, 'ș'.repeat(37));
    await send(user);

    expect(await screen.findByText('Parola este prea lungă. Scurteaz-o puțin.')).toBeTruthy();
  });

  it.each([
    [409, 'EMAIL_TAKEN', 'email', 'TAKEN', 'Email', 'Există deja un cont cu acest email.'],
    [
      400,
      'VALIDATION_FAILED',
      'password',
      'BREACHED_PASSWORD',
      'Parolă',
      'Parola aceasta apare în liste de parole furate. Alege alta.',
    ],
  ] as const)(
    'puts a %i %s next to the field and takes the user there',
    async (status, code, field, fieldCode, label, text) => {
      const user = await openApp('/register');
      await fillIn(user);
      await send(user);

      refuse(await nextRequest('POST', REGISTER), status, code, { fields: { [field]: fieldCode } });

      expect(await screen.findByText(text)).toBeTruthy();
      expect(screen.queryByRole('alert')).toBeNull();
      const input = screen.getByLabelText(label);
      await waitFor(() => {
        expect(document.activeElement).toBe(input);
      });

      await user.type(input, 'x');
      await waitFor(() => {
        expect(screen.queryByText(text)).toBeNull();
      });
    },
  );

  it('takes no corrections while the account is being created, and any after that fails', async () => {
    const user = await openApp('/register');
    await fillIn(user);
    await send(user);
    const register = await nextRequest('POST', REGISTER);

    const email = screen.getByLabelText<HTMLInputElement>('Email');
    await user.type(email, 'x');
    expect(email.value).toBe('ioana@atelier-nord.test');

    loseConnection(register);
    await screen.findByRole('alert');
    await user.type(email, 'x');
    await send(user);
    expect(bodyOf(await nextRequest('POST', REGISTER))).toMatchObject({
      email: 'ioana@atelier-nord.testx',
    });
  });

  it('asks the server again even if a refused value has not changed', async () => {
    const user = await openApp('/register');
    await fillIn(user);
    await send(user);
    refuse(await nextRequest('POST', REGISTER), 409, 'EMAIL_TAKEN', { fields: { email: 'TAKEN' } });
    await screen.findByText('Există deja un cont cu acest email.');

    await send(user);

    (await nextRequest('POST', REGISTER)).flush({ shopId: 'shop-nord', userId: 'user-ioana' });
    (await nextRequest('POST', LOGIN)).flush(sessionOf(currentUser()));
  });

  it('sends the user to sign in if the new account could not be opened', async () => {
    const user = await openApp('/register');
    await fillIn(user);
    await send(user);
    (await nextRequest('POST', REGISTER)).flush({ shopId: 'shop-nord', userId: 'user-ioana' });
    loseConnection(await nextRequest('POST', LOGIN));

    expect(textOf(await screen.findByRole('status'))).toBe(
      'Contul este creat. Intră cu emailul și parola pe care le-ai ales.',
    );
    expect(address()).toBe('/sign-in?registered=');
  });
});
