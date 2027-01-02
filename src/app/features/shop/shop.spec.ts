import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { bodyOf, currentUser, loseConnection, nextRequest, refuse } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp, textOf } from '../../../testing/open-app';
import { drawPhotos } from '../../../testing/photos';
import { SHOP } from '../../../testing/records';
import { Role } from '../../core/api/models';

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
      ['Siglă', 'Necompletat'],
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

describe('ShopLogo', () => {
  const UPLOAD = '/api/v1/uploads/logo';
  const LOGO = 'http://storage.test/logo?signature=1';

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function openShop(logoUrl?: string, as: Role = 'OWNER') {
    const user = await openApp('/shop', { as });
    (await nextRequest('GET', SHOP_URL)).flush({ ...SHOP, logoUrl });
    await screen.findByText('RO 18452093');
    return user;
  }

  it('can be deleted but not replaced while uploads are switched off', async () => {
    await openShop(LOGO);
    (await nextRequest('GET', '/api/v1/features')).flush({ registration: true, uploads: false });

    expect(await screen.findByText(/^Acum nu se poate pune altă siglă/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Schimbă sigla' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Șterge sigla' })).toBeTruthy();
  });

  function choose(file: File): void {
    const picker = document.querySelector<HTMLInputElement>('input[type=file]');
    Object.defineProperty(picker, 'files', { value: { item: () => file }, configurable: true });
    picker?.dispatchEvent(new Event('change'));
  }

  it('is added smaller, without losing its transparent background', async () => {
    const drawings = drawPhotos();
    await openShop();
    expect(screen.getByRole('button', { name: 'Adaugă sigla' })).toBeTruthy();
    choose(new File(['\x89PNG'], 'sigla.png', { type: 'image/png' }));

    const request = await nextRequest('PUT', UPLOAD);
    expect((request.request.body as Blob).type).toBe('image/png');
    expect(drawings[0].canvas.width).toBe(1000);
    request.flush({ ...SHOP, logoUrl: LOGO, version: 6 });
    (await nextRequest('GET', SHOP_URL)).flush({ ...SHOP, logoUrl: LOGO, version: 6 });

    const logo = await screen.findByRole('img', { name: 'Sigla Atelier Nord' });
    expect(logo.getAttribute('src')).toBe(LOGO);
  });

  it('says what is wrong with a file that is no picture, and sends nothing', async () => {
    drawPhotos({ unreadable: true });
    await openShop();
    choose(new File(['text'], 'sigla.png'));

    expect(textOf(await screen.findByRole('alert'))).toBe(
      'Imaginea nu s-a putut deschide. Alege un fișier PNG sau JPEG.',
    );
  });

  it('stays as it was when the server cannot open the new one', async () => {
    drawPhotos();
    await openShop(LOGO);
    expect(screen.getByText(/la cel mult 625 pe 250 de pixeli/)).toBeTruthy();
    choose(new File(['\x89PNG'], 'sigla.png'));
    refuse(await nextRequest('PUT', UPLOAD), 400, 'FILE_NOT_ACCEPTED');

    expect(textOf(await screen.findByRole('alert'))).toBe(
      'Serverul nu a putut deschide imaginea, așa că nu s-a schimbat nimic. ' +
        'Încearcă alt fișier PNG sau JPEG.',
    );
    expect(screen.getByRole('img', { name: 'Sigla Atelier Nord' }).getAttribute('src')).toBe(LOGO);
    expect(screen.getByRole('button', { name: 'Schimbă sigla' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Încearcă din nou' })).toBeNull();
    TestBed.inject(HttpTestingController).expectNone(SHOP_URL);
  });

  it('is sent again with one tap when others are sending files too', async () => {
    drawPhotos();
    const user = await openShop();
    choose(new File(['\x89PNG'], 'sigla.png', { type: 'image/png' }));
    const first = await nextRequest('PUT', UPLOAD);
    refuse(first, 429, 'RATE_LIMITED', { headers: { 'Retry-After': '1' } });

    expect(textOf(await screen.findByRole('alert'))).toContain('sigla nu s-a salvat încă');
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    const again = await nextRequest('PUT', UPLOAD);
    expect(again.request.body).toBe(first.request.body);
    again.flush({ ...SHOP, logoUrl: LOGO, version: 6 });
    (await nextRequest('GET', SHOP_URL)).flush({ ...SHOP, logoUrl: LOGO, version: 6 });

    expect(await screen.findByRole('img', { name: 'Sigla Atelier Nord' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says calmly that files do not work now', async () => {
    drawPhotos();
    await openShop();
    choose(new File(['\x89PNG'], 'sigla.png'));
    refuse(await nextRequest('PUT', UPLOAD), 503, 'UPLOADS_UNAVAILABLE');

    expect(textOf(await screen.findByRole('alert'))).toContain('Restul aplicației merge');
  });

  it('is deleted after a question', async () => {
    const user = await openShop(LOGO);
    await user.click(screen.getByRole('button', { name: 'Șterge sigla' }));
    const question = await screen.findByRole('alertdialog');
    await user.click(within(question).getByRole('button', { name: 'Șterge sigla' }));
    (await nextRequest('DELETE', '/api/v1/shop/logo')).flush(null);
    (await nextRequest('GET', SHOP_URL)).flush(SHOP);

    expect(await screen.findByRole('button', { name: 'Adaugă sigla' })).toBeTruthy();
  });

  it('gets a new address once if the old one is over before the picture was loaded', async () => {
    await openShop(LOGO);
    screen.getByRole('img').dispatchEvent(new Event('error'));
    const later = LOGO.replace('1', '2');
    (await nextRequest('GET', SHOP_URL)).flush({ ...SHOP, logoUrl: later });

    await waitFor(() => {
      expect(screen.getByRole('img').getAttribute('src')).toBe(later);
    });
    screen.getByRole('img').dispatchEvent(new Event('error'));
    TestBed.inject(HttpTestingController).expectNone(SHOP_URL);
  });

  it('can only be seen by a mechanic', async () => {
    await openShop(LOGO, 'MECHANIC');

    expect(screen.getByRole('img', { name: 'Sigla Atelier Nord' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /sigla/ })).toBeNull();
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
