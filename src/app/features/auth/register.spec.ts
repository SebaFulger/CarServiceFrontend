import { screen, waitFor } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, loseConnection, nextRequest, refuse } from '../../../testing/api';
import { openApp, textOf } from '../../../testing/open-app';

const REGISTER = '/api/v1/auth/register';

describe('Register', () => {
  async function send(user: UserEvent, email = 'ioana@atelier-nord.test'): Promise<void> {
    await user.type(await screen.findByLabelText('Email'), email);
    await user.click(screen.getByRole('button', { name: 'Trimite linkul' }));
  }

  it('asks for the email and nothing else, and then for a look at it', async () => {
    const user = await openApp('/register');
    await send(user, ' ioana@atelier-nord.test');
    expect(screen.getAllByRole('textbox')).toHaveLength(1);

    const register = await nextRequest('POST', REGISTER);
    expect(bodyOf(register)).toEqual({ email: 'ioana@atelier-nord.test', language: 'RO' });
    register.flush(null, { status: 202, statusText: 'Accepted' });

    const heading = await screen.findByRole('heading', { level: 1, name: 'Uită-te în email' });
    await waitFor(() => {
      expect(document.activeElement).toBe(heading);
    });
    expect(screen.getByText(/^Am trimis un email la ioana@atelier-nord\.test\./)).toBeTruthy();
    // There is no account yet, and the server has not said whether there was one.
    expect(textOf(document.body)).not.toContain('Există deja');
  });

  it('says at once that no new shops are taken, before anybody types', async () => {
    await openApp('/register');
    (await nextRequest('GET', '/api/v1/features')).flush({ registration: false, uploads: true });

    expect(
      await screen.findByText('Nu primim service-uri noi acum. Revino mai târziu.'),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Email')).toBeNull();
    expect(screen.getByRole('link', { name: 'Intră în cont' })).toBeTruthy();
  });

  it('says so too when that has changed while somebody was typing', async () => {
    const user = await openApp('/register');
    await send(user);
    refuse(await nextRequest('POST', REGISTER), 403, 'REGISTRATION_CLOSED');

    expect(textOf(await screen.findByRole('alert'))).toContain('Nu primim service-uri noi acum.');
    expect(screen.getByLabelText<HTMLInputElement>('Email').value).toBe('ioana@atelier-nord.test');
  });

  it.each(['/register', '/sign-in', '/forgot-password'])(
    'keeps what is typed at %s for somebody who reads the terms, and their language',
    async (page) => {
      await openApp(page, { language: 'en' });

      const terms = await screen.findByRole('link', { name: /^Terms of use/ });
      expect(terms.getAttribute('target')).toBe('_blank');
      expect(terms.getAttribute('href')).toBe(`${location.origin}/terms?lang=en`);
    },
  );

  it('asks for the email in the language on the screen', async () => {
    const user = await openApp('/register', { language: 'en' });
    await user.type(await screen.findByLabelText('Email'), 'ioana@atelier-nord.test');
    await user.click(screen.getByRole('button', { name: 'Send the link' }));

    expect(bodyOf(await nextRequest('POST', REGISTER))).toMatchObject({ language: 'EN' });
  });

  it.each(['fără@exemplu.ro', 'ana@mașină.ro', 'ana@localhost'])(
    'says what an address like %s may not have, before it is sent',
    async (email) => {
      const user = await openApp('/register');
      await send(user, email);

      expect(await screen.findByText(/Folosește doar litere fără diacritice/)).toBeTruthy();
      await waitFor(() => {
        expect(document.activeElement).toBe(screen.getByLabelText('Email'));
      });
    },
  );

  it('takes the odd signs that an address may have', async () => {
    const user = await openApp('/register');
    await send(user, "o'brien+x@xn--main-0fb3m.ro");

    expect(bodyOf(await nextRequest('POST', REGISTER))).toMatchObject({
      email: "o'brien+x@xn--main-0fb3m.ro",
    });
  });

  describe('once the email is on its way', () => {
    async function openSent(): Promise<UserEvent> {
      const user = await openApp('/register');
      await send(user);
      (await nextRequest('POST', REGISTER)).flush(null);
      await screen.findByRole('heading', { name: 'Uită-te în email' });
      return user;
    }

    it('sends another one, and says that each link works', async () => {
      const user = await openSent();
      await user.click(screen.getByRole('button', { name: 'Trimite din nou' }));

      const again = await nextRequest('POST', REGISTER);
      expect(bodyOf(again)).toEqual({ email: 'ioana@atelier-nord.test', language: 'RO' });
      again.flush(null);

      expect(textOf(await screen.findByRole('status'))).toBe(
        'Am cerut încă un email. Merge linkul din oricare dintre ele.',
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

    it('gives back the address when it was wrong', async () => {
      const user = await openSent();
      await user.click(screen.getByRole('button', { name: 'Schimbă adresa' }));

      const email = await screen.findByLabelText<HTMLInputElement>('Email');
      expect(email.value).toBe('ioana@atelier-nord.test');
      await user.clear(email);
      await send(user, 'ioana.serban@atelier-nord.test');

      expect(bodyOf(await nextRequest('POST', REGISTER))).toMatchObject({
        email: 'ioana.serban@atelier-nord.test',
      });
    });
  });

  it('puts what the server refuses next to the field, until it changes', async () => {
    const user = await openApp('/register');
    await send(user);
    refuse(await nextRequest('POST', REGISTER), 400, 'VALIDATION_FAILED', {
      fields: { email: 'INVALID_FORMAT' },
    });

    expect(await screen.findByText(/^Scrie un email complet/)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    const email = screen.getByLabelText('Email');
    await waitFor(() => {
      expect(document.activeElement).toBe(email);
    });
    await user.type(email, 'x');
    await waitFor(() => {
      expect(screen.queryByText(/^Scrie un email complet/)).toBeNull();
    });
  });

  it('takes no corrections while it is being sent, and any after that fails', async () => {
    const user = await openApp('/register');
    await send(user);
    const register = await nextRequest('POST', REGISTER);

    const email = screen.getByLabelText<HTMLInputElement>('Email');
    await user.type(email, 'x');
    expect(email.value).toBe('ioana@atelier-nord.test');

    loseConnection(register);
    await screen.findByRole('alert');
    await send(user, 'x');
    expect(bodyOf(await nextRequest('POST', REGISTER))).toMatchObject({
      email: 'ioana@atelier-nord.testx',
    });
  });

  it('asks the server again even if a refused value has not changed', async () => {
    const user = await openApp('/register');
    await send(user);
    refuse(await nextRequest('POST', REGISTER), 400, 'VALIDATION_FAILED', {
      fields: { email: 'INVALID_FORMAT' },
    });
    await screen.findByText(/^Scrie un email complet/);

    await user.click(screen.getByRole('button', { name: 'Trimite linkul' }));

    (await nextRequest('POST', REGISTER)).flush(null);
    expect(await screen.findByRole('heading', { name: 'Uită-te în email' })).toBeTruthy();
  });
});
