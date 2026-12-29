import { screen, waitFor } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, loseConnection, nextRequest, refuse } from '../../../testing/api';
import { openApp, textOf } from '../../../testing/open-app';

const REGISTER = '/api/v1/auth/register';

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

  it('asks for the shop, and then for a look at the email', async () => {
    const user = await openApp('/register');
    await fillIn(user);
    await send(user);

    const register = await nextRequest('POST', REGISTER);
    expect(bodyOf(register)).toEqual({
      shopName: 'Atelier Nord',
      fullName: 'Ioana Șerban',
      email: 'ioana@atelier-nord.test',
      password: 'correct horse battery',
      language: 'RO',
    });
    register.flush(null, { status: 202, statusText: 'Accepted' });

    const heading = await screen.findByRole('heading', { level: 1, name: 'Uită-te în email' });
    await waitFor(() => {
      expect(document.activeElement).toBe(heading);
    });
    expect(screen.getByText(/^Am trimis un email la ioana@atelier-nord\.test\./)).toBeTruthy();
    // There is no account yet, and the server has not said whether there was one.
    expect(textOf(document.body)).not.toContain('Există deja');
  });

  it('asks for the emails in the language on the screen', async () => {
    const user = await openApp('/register', { language: 'en' });
    await user.type(await screen.findByLabelText('Shop name'), 'North Garage');
    await user.type(screen.getByLabelText('Your name'), 'Ioana Șerban');
    await user.type(screen.getByLabelText('Email'), 'ioana@atelier-nord.test');
    await user.type(screen.getByLabelText('Password'), 'correct horse battery');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(bodyOf(await nextRequest('POST', REGISTER))).toMatchObject({ language: 'EN' });
  });

  describe('once the email is on its way', () => {
    async function openSent(): Promise<UserEvent> {
      const user = await openApp('/register');
      await fillIn(user);
      await send(user);
      (await nextRequest('POST', REGISTER)).flush(null);
      await screen.findByRole('heading', { name: 'Uită-te în email' });
      return user;
    }

    it('sends it again with the same details, and says which link works', async () => {
      const user = await openSent();
      await user.click(screen.getByRole('button', { name: 'Trimite din nou' }));

      const again = await nextRequest('POST', REGISTER);
      expect(bodyOf(again)).toMatchObject({
        shopName: 'Atelier Nord',
        email: 'ioana@atelier-nord.test',
        password: 'correct horse battery',
      });
      again.flush(null);

      expect(textOf(await screen.findByRole('status'))).toBe(
        'Am cerut încă un email. Merge doar linkul din cel mai nou.',
      );
    });

    it('says why it could not be sent again, and lets the person try once more', async () => {
      const user = await openSent();
      await user.click(screen.getByRole('button', { name: 'Trimite din nou' }));
      refuse(await nextRequest('POST', REGISTER), 429, 'RATE_LIMITED', {
        headers: { 'Retry-After': '1800' },
      });

      expect(textOf(await screen.findByRole('alert'))).toBe(
        'Prea multe cereri într-un timp scurt. Încearcă din nou peste 30 de minute.',
      );
      await user.click(screen.getByRole('button', { name: 'Trimite din nou' }));
      (await nextRequest('POST', REGISTER)).flush(null);
      expect(await screen.findByRole('status')).toBeTruthy();
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('gives back the form with everything in it when the address was wrong', async () => {
      const user = await openSent();
      await user.click(screen.getByRole('button', { name: 'Schimbă adresa' }));

      const email = await screen.findByLabelText<HTMLInputElement>('Email');
      expect(screen.getByLabelText<HTMLInputElement>('Numele service-ului').value).toBe(
        'Atelier Nord',
      );
      await user.clear(email);
      await user.type(email, 'ioana.serban@atelier-nord.test');
      await send(user);

      expect(bodyOf(await nextRequest('POST', REGISTER))).toMatchObject({
        email: 'ioana.serban@atelier-nord.test',
        password: 'correct horse battery',
      });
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
    [
      400,
      'VALIDATION_FAILED',
      'email',
      'INVALID_FORMAT',
      'Email',
      'Scrie un email complet, de exemplu nume@exemplu.ro.',
    ],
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

  it('takes no corrections while it is being sent, and any after that fails', async () => {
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
    refuse(await nextRequest('POST', REGISTER), 400, 'VALIDATION_FAILED', {
      fields: { password: 'BREACHED_PASSWORD' },
    });
    await screen.findByText(/apare în liste de parole furate/);

    await send(user);

    (await nextRequest('POST', REGISTER)).flush(null);
    expect(await screen.findByRole('heading', { name: 'Uită-te în email' })).toBeTruthy();
  });
});
