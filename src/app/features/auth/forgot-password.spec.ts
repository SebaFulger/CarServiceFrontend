import { screen } from '@testing-library/dom';
import { bodyOf, loseConnection, nextRequest } from '../../../testing/api';
import { openApp, textOf } from '../../../testing/open-app';

const RESET = '/api/v1/auth/password-reset';

describe('ForgotPassword', () => {
  async function askFor(email: string) {
    const user = await openApp('/forgot-password');
    await user.type(await screen.findByLabelText('Email'), email);
    await user.click(screen.getByRole('button', { name: 'Trimite linkul' }));
    return user;
  }

  it('says what happens without saying whether the address has an account', async () => {
    const user = await askFor(' ioana@atelier-nord.test ');
    const reset = await nextRequest('POST', RESET);
    expect(bodyOf(reset)).toEqual({ email: 'ioana@atelier-nord.test' });
    reset.flush(null, { status: 202, statusText: 'Accepted' });

    await screen.findByRole('heading', { level: 1, name: 'Uită-te în email' });
    expect(
      screen.getByText(/^Dacă există un cont cu adresa ioana@atelier-nord\.test, primești/),
    ).toBeTruthy();
    // Without an account no email comes, and this is the most likely reason.
    expect(screen.getByText(/nu ai deschis linkul din primul email\?/)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Trimite din nou' }));
    expect(bodyOf(await nextRequest('POST', RESET))).toEqual({ email: 'ioana@atelier-nord.test' });
  });

  it('keeps the address when the connection drops', async () => {
    await askFor('ioana@atelier-nord.test');
    loseConnection(await nextRequest('POST', RESET));

    expect(textOf(await screen.findByRole('alert'))).toContain('Verifică internetul');
    expect(screen.getByLabelText<HTMLInputElement>('Email').value).toBe('ioana@atelier-nord.test');
  });
});
