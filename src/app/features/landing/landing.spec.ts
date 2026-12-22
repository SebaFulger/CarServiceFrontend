import { screen, waitFor, within } from '@testing-library/dom';
import { address, openApp, textOf } from '../../../testing/open-app';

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

  it('takes someone who is signed in straight to their vehicles', async () => {
    await openApp('/', { as: 'MECHANIC' });

    await waitFor(() => {
      expect(address()).toBe('/vehicles');
    });
  });
});
