import { screen, waitFor, within } from '@testing-library/dom';
import { loseConnection, nextRequest } from '../../../testing/api';
import { address, drawn, openApp, textOf } from '../../../testing/open-app';

describe('Landing', () => {
  it('says what the product does and offers both ways in', async () => {
    await openApp('/');

    await screen.findByRole('heading', {
      level: 1,
      name: 'Tot istoricul mașinii, după numărul de înmatriculare',
    });
    const register = screen.getByRole('link', { name: 'Creează cont pentru service' });
    expect(register.getAttribute('href')).toBe('/register');
    for (const signIn of screen.getAllByRole('link', { name: 'Intră în cont' })) {
      expect(signIn.getAttribute('href')).toBe('/sign-in');
    }
  });

  it('shows the sheet of a car and says that it is an example', async () => {
    await openApp('/');

    const example = await screen.findByRole('region', { name: 'Exemplu' });
    expect(within(example).getByText('B 123 KLM')).toBeTruthy();
    expect(within(example).getByText('9 dec. 2026')).toBeTruthy();
    expect(textOf(example)).toContain('1.980,00 lei');
    expect(within(example).queryByRole('link')).toBeNull();
  });

  it('follows the language, down to dates and amounts', async () => {
    const user = await openApp('/');
    await user.click(await screen.findByRole('radio', { name: 'English' }));

    const example = await screen.findByRole('region', { name: 'Example' });
    expect(textOf(example)).toContain('Timing belt and water pump');
    expect(textOf(example)).toContain('3 Nov 2025');
    expect(textOf(example)).toContain('RON 1,980.00');
  });

  it('offers no account while new shops are switched off, and still the way in', async () => {
    await openApp('/');
    (await nextRequest('GET', '/api/v1/features')).flush({ registration: false, uploads: true });

    expect(
      await screen.findByText('Nu primim service-uri noi acum. Revino mai târziu.'),
    ).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Creează cont pentru service' })).toBeNull();
    expect(screen.getAllByRole('link', { name: 'Intră în cont' })).toHaveLength(2);
  });

  it('offers everything if nobody can say what is switched off', async () => {
    await openApp('/');
    loseConnection(await nextRequest('GET', '/api/v1/features'));
    await drawn();

    expect(screen.getByRole('link', { name: 'Creează cont pentru service' })).toBeTruthy();
  });

  it('leads to the legal texts', async () => {
    await openApp('/');

    const links = await screen.findByRole('navigation', { name: 'Termeni și date personale' });
    expect(
      within(links)
        .getAllByRole('link')
        .map((link) => [textOf(link), link.getAttribute('href')]),
    ).toEqual([
      ['Termeni de utilizare', '/terms'],
      ['Confidențialitate', '/privacy'],
      ['Prelucrarea datelor', '/data-processing'],
      ['Cookie-uri', '/cookies'],
    ]);
  });

  it('takes someone who is signed in straight to their day', async () => {
    await openApp('/', { as: 'MECHANIC' });

    await waitFor(() => {
      expect(address()).toBe('/today');
    });
  });
});
