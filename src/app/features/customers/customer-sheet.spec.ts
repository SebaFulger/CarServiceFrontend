import { screen, waitFor, within } from '@testing-library/dom';
import { loseConnection, nextRequest, refuse } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp, textOf } from '../../../testing/open-app';
import { CUSTOMER } from '../../../testing/records';
import { Customer, Role } from '../../core/api/models';

const CUSTOMER_URL = '/api/v1/customers/customer-stefan';
const ARCHIVED: Customer = { ...CUSTOMER, archivedAt: '2026-12-20T08:00:00Z', version: 7 };

describe('CustomerSheet', () => {
  async function open(as: Role, customer = CUSTOMER) {
    const user = await openApp('/customers/customer-stefan', { as });
    (await nextRequest('GET', CUSTOMER_URL)).flush(customer);
    await screen.findByRole('heading', { name: 'Ștefan Țurcanu' });
    return user;
  }

  function facts(): string[] {
    return screen
      .getAllByRole('term')
      .map((term) => `${textOf(term)}: ${textOf(term.nextElementSibling ?? term)}`);
  }

  it('shows how to reach the customer and what they agreed to', async () => {
    await open('READ_ONLY');

    expect(facts()).toEqual([
      'Telefon: 0744 118 203',
      'Email: stefan.turcanu@posta.test',
      'Preferă: SMS',
      'Adresă: Str. Fabricii 12, Cluj-Napoca',
      'A acceptat: SMS despre mașină, din 1 dec. 2026',
      'Note: Sună după ora 16.',
    ]);
    expect(screen.getByRole('link', { name: '0744 118 203' }).getAttribute('href')).toBe(
      'tel:0744118203',
    );
  });

  it('leaves out what nobody has noted, but says that there is no consent', async () => {
    const { id, name, vehicleCount, createdAt, updatedAt, version } = CUSTOMER;
    await open('OWNER', { id, name, vehicleCount, createdAt, updatedAt, version });

    expect(facts()).toEqual(['A acceptat: Nimic încă']);
  });

  it('keeps the name out of the title, which browsers remember', async () => {
    await open('OWNER');

    expect(document.title).toBe('Fișa clientului · CarService');
  });

  it('archives the customer and brings them back', async () => {
    const user = await open('MECHANIC');

    await user.click(screen.getByRole('button', { name: 'Arhivează clientul' }));
    (await nextRequest('POST', `${CUSTOMER_URL}/archive`)).flush(ARCHIVED);
    // The old answer stays on the screen until the new one is there.
    const reload = await nextRequest('GET', CUSTOMER_URL);
    expect(screen.getByRole('heading', { name: 'Ștefan Țurcanu' })).toBeTruthy();
    reload.flush(ARCHIVED);
    expect(await screen.findByText(/În arhivă din 20 dec\. 2026/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Arhivează clientul' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Readu din arhivă' }));
    (await nextRequest('POST', `${CUSTOMER_URL}/restore`)).flush(CUSTOMER);
    (await nextRequest('GET', CUSTOMER_URL)).flush(CUSTOMER);
    await waitFor(() => {
      expect(screen.queryByText(/În arhivă din/)).toBeNull();
    });
    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toBe(
        'Ștefan Țurcanu este din nou în lista de clienți.',
      );
    });
  });

  it('explains why the customer could not be archived', async () => {
    const user = await open('MECHANIC');
    await user.click(screen.getByRole('button', { name: 'Arhivează clientul' }));

    loseConnection(await nextRequest('POST', `${CUSTOMER_URL}/archive`));

    expect(textOf(await screen.findByRole('alert'))).toContain('Verifică internetul');
    expect(screen.getByRole('button', { name: 'Arhivează clientul' })).toBeTruthy();
  });

  it('offers someone who may only look nothing to change', async () => {
    await open('READ_ONLY', ARCHIVED);

    expect(await screen.findByText(/În arhivă din/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Readu din arhivă' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Modifică clientul' })).toBeNull();
  });

  it('puts the same actions in a menu on a phone', async () => {
    usePhone();
    const user = await open('OWNER');

    await user.click(screen.getByRole('button', { name: 'Mai multe acțiuni' }));
    const menu = await screen.findByRole('dialog');
    const offered = within(menu).getAllByRole('button').map(textOf);
    expect(offered).toEqual([
      'Modifică clientul',
      'Arhivează clientul',
      'Jurnalul fișei',
      'Renunță',
    ]);
    await user.click(within(menu).getByRole('button', { name: 'Arhivează clientul' }));

    expect(await nextRequest('POST', `${CUSTOMER_URL}/archive`)).toBeTruthy();
  });

  it('says that a customer does not exist, and leads back to the list', async () => {
    await openApp('/customers/customer-stefan', { as: 'OWNER' });
    refuse(await nextRequest('GET', CUSTOMER_URL), 404, 'CUSTOMER_NOT_FOUND');

    expect(textOf(await screen.findByRole('alert'))).toBe('Clientul nu există sau a fost șters.');
    expect(address()).toBe('/customers/customer-stefan');
    expect(screen.getByRole('link', { name: 'Înapoi la Clienți' })).toBeTruthy();
  });
});
