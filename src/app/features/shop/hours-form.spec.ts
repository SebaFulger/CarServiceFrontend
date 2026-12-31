import { fireEvent, screen, waitFor } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, nextRequest, refuse } from '../../../testing/api';
import { address, mistakeIn, openApp } from '../../../testing/open-app';
import { SETTINGS } from '../../../testing/records';
import { ApiShopSettings } from '../../core/api/models';

const URL = '/api/v1/shop/settings';

describe('the opening hours', () => {
  async function open(settings: ApiShopSettings = SETTINGS): Promise<UserEvent> {
    const user = await openApp('/shop/settings', { as: 'OWNER' });
    (await nextRequest('GET', URL)).flush(settings);
    await screen.findByRole('checkbox', { name: 'luni' });
    return user;
  }

  const day = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name });
  const input = (label: string) => screen.getByLabelText<HTMLInputElement>(label);

  function put(label: string, value: string): void {
    fireEvent.input(input(label), { target: { value } });
    fireEvent.change(input(label));
    fireEvent.blur(input(label));
  }

  const save = (user: UserEvent) =>
    user.click(screen.getByRole('button', { name: 'Salvează programul' }));

  it('has a line for each day, from Monday, and times only for those that are open', async () => {
    await open();

    expect(
      screen
        .getAllByRole<HTMLInputElement>('checkbox')
        .map(({ checked, labels }) => [labels?.[0].textContent.trim(), checked]),
    ).toEqual([
      ['luni', true],
      ['marți', true],
      ['miercuri', true],
      ['joi', true],
      ['vineri', true],
      ['sâmbătă', false],
      ['duminică', false],
    ]);
    expect([input('luni, de la').value, input('luni, până la').value]).toEqual(['08:00', '17:00']);
    expect(screen.queryByLabelText('duminică, de la')).toBeNull();
    expect(screen.getAllByText('Închis')).toHaveLength(2);
  });

  it('opens and closes days, and leaves the messages to customers as they are', async () => {
    const user = await open({ ...SETTINGS, notices: ['INSPECTION'], version: 4 });
    await user.click(day('sâmbătă'));
    await waitFor(() => {
      expect(input('sâmbătă, de la').value).toBe('08:00');
    });
    put('sâmbătă, până la', '13:00');
    for (const name of ['marți', 'miercuri', 'joi', 'vineri']) {
      await user.click(day(name));
    }
    await save(user);

    const change = await nextRequest('PUT', URL);
    expect(bodyOf(change)).toEqual({
      openingHours: [
        { weekday: 'MONDAY', opens: '08:00', closes: '17:00' },
        { weekday: 'SATURDAY', opens: '08:00', closes: '13:00' },
      ],
      notices: ['INSPECTION'],
      version: 4,
    });
    change.flush({ ...SETTINGS, version: 5 });
    await waitFor(() => {
      expect(address()).toBe('/shop');
      expect(document.querySelector('ion-toast')?.message).toBe('Programul a fost salvat.');
    });
  });

  it('refuses a day that ends before it begins, and puts what the server says at the right day', async () => {
    const user = await open();
    await user.click(day('luni'));
    put('miercuri, de la', '18:00');
    await waitFor(() => {
      expect(mistakeIn(input('miercuri, până la'))).toBe(
        'Ora de închidere trebuie să fie după cea de deschidere.',
      );
    });
    put('miercuri, de la', '09:00');
    await waitFor(() => {
      expect(mistakeIn(input('miercuri, până la'))).toBeUndefined();
    });

    await save(user);
    // Monday is closed, so Wednesday is the second one that was sent.
    refuse(await nextRequest('PUT', URL), 400, 'VALIDATION_FAILED', {
      fields: { 'openingHours[1].closes': 'OUT_OF_RANGE' },
    });
    await waitFor(() => {
      expect(mistakeIn(input('miercuri, până la'))).toBeTruthy();
    });
  });

  it('is for owners', async () => {
    await openApp('/shop/settings', { as: 'MECHANIC' });

    expect(await screen.findByRole('heading', { name: 'Nu ai acces aici' })).toBeTruthy();
  });
});
