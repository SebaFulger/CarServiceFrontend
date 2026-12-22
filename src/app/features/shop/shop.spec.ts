import { screen, waitFor, within } from '@testing-library/dom';
import { bodyOf, currentUser, loseConnection, nextRequest, refuse } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp, textOf } from '../../../testing/open-app';
import { SHOP } from '../../../testing/records';

const SHOP_URL = '/api/v1/shop';
const ME = '/api/v1/users/me';

describe('ShopSheet', () => {
  function facts(): string[][] {
    const values = screen.getAllByRole('definition').map(textOf);
    return screen.getAllByRole('term').map((term, index) => [textOf(term), values[index]]);
  }

  it('shows everyone the details, and what is still missing', async () => {
    await openApp('/shop', { as: 'READ_ONLY' });
    (await nextRequest('GET', SHOP_URL)).flush(SHOP);

    await screen.findByText('RO 18452093');
    expect(facts()).toEqual([
      ['Numele service-ului', 'Atelier Nord'],
      ['CUI', 'RO 18452093'],
      ['Telefon', '0264 555 018'],
      ['Stradă și număr', 'Necompletat'],
      ['Localitate', 'Cluj-Napoca'],
      ['Monedă', 'RON'],
    ]);
    expect(screen.queryByRole('link', { name: 'Modifică datele' })).toBeNull();
  });

  it('lets the owner change them', async () => {
    const user = await openApp('/shop', { as: 'OWNER' });
    (await nextRequest('GET', SHOP_URL)).flush(SHOP);

    await user.click(await screen.findByRole('link', { name: 'Modifică datele' }));

    await waitFor(() => {
      expect(address()).toBe('/shop/edit');
    });
  });

  it('says what went wrong and tries again', async () => {
    const user = await openApp('/shop', { as: 'OWNER' });
    loseConnection(await nextRequest('GET', SHOP_URL));

    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('GET', SHOP_URL)).flush(SHOP);

    expect(await screen.findByText('RO 18452093')).toBeTruthy();
  });

  it('leads back to the account on a phone, where the menu has no room for it', async () => {
    usePhone();
    await openApp('/shop', { as: 'MECHANIC' });

    const back = await screen.findByRole('link', { name: 'Înapoi la Cont' });
    expect(back.getAttribute('href')).toBe('/account');
  });
});

describe('ShopForm', () => {
  function input(label: string | RegExp): HTMLInputElement {
    return screen.getByLabelText<HTMLInputElement>(label);
  }

  async function openForm() {
    const user = await openApp('/shop/edit', { as: 'OWNER' });
    (await nextRequest('GET', SHOP_URL)).flush(SHOP);
    await screen.findByLabelText('Numele service-ului');
    return user;
  }

  function save(): HTMLElement {
    return screen.getByRole('button', { name: 'Salvează datele' });
  }

  it('saves the changes and shows the new name in the menu', async () => {
    const user = await openForm();
    await user.clear(input('Numele service-ului'));
    await user.type(input('Numele service-ului'), 'Atelier Nord-Vest');
    await user.type(input(/Stradă și număr/), 'Str. Fabricii 12');
    await user.clear(input(/Telefon/));
    await user.click(save());

    const update = await nextRequest('PUT', SHOP_URL);
    expect(bodyOf(update)).toEqual({
      name: 'Atelier Nord-Vest',
      taxId: 'RO 18452093',
      address: 'Str. Fabricii 12',
      city: 'Cluj-Napoca',
      version: 5,
    });
    update.flush(SHOP);
    const me = currentUser('OWNER');
    (await nextRequest('GET', ME)).flush({
      ...me,
      shop: { ...me.shop, name: 'Atelier Nord-Vest' },
    });

    const menu = screen.getByRole('navigation', { name: 'Meniu principal' });
    expect(await within(menu).findByText('Atelier Nord-Vest')).toBeTruthy();
    await waitFor(() => {
      expect(address()).toBe('/shop');
    });
  });

  it('puts what the server refuses next to its field', async () => {
    const user = await openForm();
    await user.type(input(/Telefon/), '9');
    await user.click(save());

    refuse(await nextRequest('PUT', SHOP_URL), 400, 'VALIDATION_FAILED', {
      fields: { phone: 'INVALID_FORMAT' },
    });

    expect(await screen.findByText(/Scrie numărul cu cifre/)).toBeTruthy();
  });

  it('keeps what was typed when another owner saved first', async () => {
    const user = await openForm();
    await user.type(input(/Localitate/), ' Est');
    await user.click(save());
    refuse(await nextRequest('PUT', SHOP_URL), 409, 'STALE_VERSION');

    expect(textOf(await screen.findByRole('alert'))).toContain('Altcineva a salvat modificări');
    expect(input(/Localitate/).value).toBe('Cluj-Napoca Est');
    await user.click(screen.getByRole('button', { name: 'Încarcă varianta salvată' }));
    (await nextRequest('GET', SHOP_URL)).flush({ ...SHOP, city: 'Florești', version: 6 });

    await waitFor(() => {
      expect(input(/Localitate/).value).toBe('Florești');
    });
  });

  it('is closed to everyone but the owner', async () => {
    await openApp('/shop/edit', { as: 'MECHANIC' });

    expect(await screen.findByRole('heading', { name: 'Nu ai acces aici' })).toBeTruthy();
  });
});
