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
    (await nextRequest('GET', SHOP_URL)).flush({
      ...SHOP,
      website: 'https://atelier-nord.test',
      labourRate: 150,
      reportFooter: 'Garanție 12 luni la manoperă.',
    });

    await screen.findByText('RO 18452093');
    expect(facts()).toEqual([
      ['Numele service-ului', 'Atelier Nord'],
      ['CUI', 'RO 18452093'],
      ['Telefon', '0264 555 018'],
      ['Email', 'Necompletat'],
      ['Site', 'https://atelier-nord.test'],
      ['Stradă și număr', 'Necompletat'],
      ['Localitate', 'Cluj-Napoca'],
      ['Monedă', 'Leu (RON)'],
      ['Tarif pe oră de manoperă', '150,00 lei'],
      ['Limbă', 'Română'],
      ['Text sub rapoarte', 'Garanție 12 luni la manoperă.'],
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
      currency: 'RON',
      language: 'RO',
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

  it('saves how the shop charges and what it prints', async () => {
    const user = await openForm();
    await user.type(input(/Email/), 'contact@atelier-nord.test');
    await user.type(input(/Site/), 'www.atelier-nord.test');
    await user.selectOptions(screen.getByLabelText('Monedă'), 'Euro (EUR)');
    await user.type(input(/Tarif pe oră/), '32,5');
    await user.selectOptions(screen.getByLabelText('Limbă'), 'English');
    await user.type(input(/Text sub rapoarte/), ' Garanție 12 luni.{Enter}Piese originale. ');
    await user.click(save());

    expect(bodyOf(await nextRequest('PUT', SHOP_URL))).toMatchObject({
      email: 'contact@atelier-nord.test',
      website: 'https://www.atelier-nord.test',
      currency: 'EUR',
      labourRate: 32.5,
      language: 'EN',
      reportFooter: 'Garanție 12 luni.\nPiese originale.',
    });
  });

  it('shows the rate as it is written here, and leaves it out when it is cleared', async () => {
    const user = await openApp('/shop/edit', { as: 'OWNER' });
    (await nextRequest('GET', SHOP_URL)).flush({ ...SHOP, labourRate: 1150.5 });
    const rate = await screen.findByLabelText<HTMLInputElement>(/Tarif pe oră/);
    expect(rate.value).toBe('1.150,50');

    await user.clear(rate);
    await user.click(save());

    expect(bodyOf(await nextRequest('PUT', SHOP_URL))).not.toHaveProperty('labourRate');
  });

  it('says why the currency cannot change any more', async () => {
    const user = await openForm();
    await user.selectOptions(screen.getByLabelText('Monedă'), 'Euro (EUR)');
    await user.click(save());
    refuse(await nextRequest('PUT', SHOP_URL), 409, 'CURRENCY_LOCKED');

    expect(textOf(await screen.findByRole('alert'))).toBe(
      'Moneda nu se mai poate schimba, pentru că ai deja prețuri salvate în cea veche.',
    );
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
