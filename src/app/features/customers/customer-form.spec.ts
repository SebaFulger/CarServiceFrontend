import { screen, waitFor } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, keyOf, loseConnection, nextRequest, refuse } from '../../../testing/api';
import { address, openApp, textOf } from '../../../testing/open-app';
import { CUSTOMER } from '../../../testing/records';
import { Customer } from '../../core/api/models';

const CUSTOMERS = '/api/v1/customers';
const CUSTOMER_URL = `${CUSTOMERS}/customer-stefan`;

describe('CustomerForm', () => {
  function input(label: string | RegExp): HTMLInputElement {
    return screen.getByLabelText<HTMLInputElement>(label);
  }

  function consent(name: RegExp): HTMLInputElement {
    return screen.getByRole<HTMLInputElement>('checkbox', { name });
  }

  function save(): HTMLElement {
    return screen.getByRole('button', { name: 'Salvează clientul' });
  }

  async function openNew() {
    const user = await openApp('/customers/new', { as: 'MECHANIC' });
    await screen.findByRole('heading', { name: 'Client nou' });
    return user;
  }

  async function openEdit(rest: Partial<Customer> = {}) {
    const user = await openApp('/customers/customer-stefan/edit', { as: 'MECHANIC' });
    (await nextRequest('GET', CUSTOMER_URL)).flush({ ...CUSTOMER, ...rest });
    await screen.findByLabelText('Numele persoanei sau al firmei');
    return user;
  }

  it('needs only a name, and takes no consent for granted', async () => {
    const user = await openNew();
    await user.type(input('Numele persoanei sau al firmei'), ' Transilvania  Livrări SRL ');
    await user.click(save());

    const create = await nextRequest('POST', CUSTOMERS);
    expect(bodyOf(create)).toEqual({
      name: 'Transilvania Livrări SRL',
      smsConsent: false,
      emailConsent: false,
      marketingConsent: false,
    });
    create.flush(CUSTOMER);
    await waitFor(() => {
      expect(address()).toBe('/customers/customer-stefan');
    });
  });

  it('says that the customer has stopped the messages, next to where they are switched on again', async () => {
    await openApp('/customers/customer-stefan/edit', { as: 'MECHANIC' });
    (await nextRequest('GET', CUSTOMER_URL)).flush({
      ...CUSTOMER,
      smsConsentAt: undefined,
      messagesStoppedAt: '2027-03-02T22:30:00Z',
    });

    const consents = await screen.findByRole('group', { name: 'Ce acceptă să primească' });
    expect(consent(/SMS despre mașină/).checked).toBe(false);
    const hint = document.getElementById(consents.getAttribute('aria-describedby') ?? '');
    expect(textOf(hint ?? document.body)).toBe(
      'Bifează doar ce a spus clientul că vrea. Păstrăm și data. A oprit mesajele pe 3 mar. 2027. Bifează doar dacă ți-a cerut el.',
    );
  });

  it('says that no SMS reaches a landline or a number from abroad, once it is typed', async () => {
    const user = await openNew();
    const hint = 'SMS-urile ajung doar la numere de mobil din România, ca 0744 123 456.';
    const phone = input(/^Telefon/);
    await user.type(phone, '0264 555 01');
    expect(screen.queryByText(hint)).toBeNull();
    await user.type(phone, '8{Tab}');

    const shown = await screen.findByText(hint);
    expect(phone.getAttribute('aria-describedby')).toBe(shown.id);
    await user.clear(phone);
    await user.type(phone, '+40 744 118 203{Tab}');
    await waitFor(() => {
      expect(screen.queryByText(hint)).toBeNull();
    });
  });

  it('says it at once of a number that is there already', async () => {
    await openEdit({ phone: '+49 151 23456789' });

    expect(await screen.findByText(/^SMS-urile ajung doar la numere de mobil/)).toBeTruthy();
  });

  describe('takes away the tick of a consent', () => {
    const CHANGED = {
      phone: /^Telefonul s-a schimbat, iar acordul pentru SMS era pentru cel vechi\./,
      email: /^Emailul s-a schimbat, iar acordul era pentru cel vechi\./,
    };
    const BOTH = { emailConsentAt: '2026-12-01T08:00:00Z' };

    async function retype(user: UserEvent, label: RegExp, value: string): Promise<void> {
      await user.clear(input(label));
      await user.type(input(label), `${value}{Tab}`);
    }

    it('when its address changes, each on its own, and sends it only if it is ticked again', async () => {
      const user = await openEdit(BOTH);
      await retype(user, /^Telefon/, '0755 111 222');
      await waitFor(() => {
        expect(consent(/SMS despre mașină/).checked).toBe(false);
      });
      expect(consent(/Email despre mașină/).checked).toBe(true);
      const why = await screen.findByText(CHANGED.phone);
      expect(why.closest('[role=status]')).not.toBeNull();
      expect(screen.queryByText(CHANGED.email)).toBeNull();

      await retype(user, /^Email (?!despre)/, 'alt@posta.test');
      expect(await screen.findByText(CHANGED.email)).toBeTruthy();
      await user.click(consent(/Email despre mașină/));
      await user.click(save());

      expect(bodyOf(await nextRequest('PUT', CUSTOMER_URL))).toMatchObject({
        ...{ phone: '0755 111 222', smsConsent: false },
        ...{ email: 'alt@posta.test', emailConsent: true },
      });
    });

    it('but not when the same number is only written in another way', async () => {
      const user = await openEdit();
      await retype(user, /^Telefon/, '+40.744.118.203');

      expect(consent(/SMS despre mașină/).checked).toBe(true);
      expect(screen.queryByText(CHANGED.phone)).toBeNull();
    });

    it('and gives back what was there with the old address, also an empty one', async () => {
      const user = await openEdit(BOTH);
      await user.click(consent(/Email despre mașină/));
      for (const [phone, email] of [
        ['0755 111 222', 'alt@posta.test'],
        ['0744 118 203', 'stefan.turcanu@posta.test'],
      ]) {
        await retype(user, /^Telefon/, phone);
        await retype(user, /^Email (?!despre)/, email);
      }

      await waitFor(() => {
        expect(screen.queryByText(CHANGED.phone)).toBeNull();
      });
      expect(consent(/SMS despre mașină/).checked).toBe(true);
      expect(consent(/Email despre mașină/).checked).toBe(false);
    });

    it('and not again while the new address is corrected', async () => {
      const user = await openEdit();
      await retype(user, /^Telefon/, '0755 111 22');
      await user.click(consent(/SMS despre mașină/));
      await retype(user, /^Telefon/, '0755 111 222');

      expect(consent(/SMS despre mașină/).checked).toBe(true);
    });
  });

  it('shows what is there, and sends all of it with the version', async () => {
    const user = await openEdit();
    expect(consent(/SMS despre mașină/).checked).toBe(true);
    expect(consent(/Oferte/).checked).toBe(false);

    await user.click(consent(/SMS despre mașină/));
    await user.click(consent(/Oferte/));
    await user.selectOptions(input(/Cum vrea să fie contactat/), 'Telefon');
    await user.clear(input(/Adresă/));
    await user.click(save());

    const update = await nextRequest('PUT', CUSTOMER_URL);
    expect(bodyOf(update)).toEqual({
      name: 'Ștefan Țurcanu',
      phone: '0744 118 203',
      email: 'stefan.turcanu@posta.test',
      preferredChannel: 'PHONE',
      notes: 'Sună după ora 16.',
      smsConsent: false,
      emailConsent: false,
      marketingConsent: true,
      version: 6,
    });
  });

  it('keeps what was typed when someone else saved first', async () => {
    const user = await openEdit();
    await user.clear(input(/Note/));
    await user.type(input(/Note/), 'Vine cu trailer');
    await user.click(save());
    refuse(await nextRequest('PUT', CUSTOMER_URL), 409, 'STALE_VERSION');

    expect(textOf(await screen.findByRole('alert'))).toContain('Altcineva a salvat modificări');
    expect(input(/Note/).value).toBe('Vine cu trailer');
    await user.click(screen.getByRole('button', { name: 'Încarcă varianta salvată' }));
    (await nextRequest('GET', CUSTOMER_URL)).flush({ ...CUSTOMER, version: 7 });
    await waitFor(() => {
      expect(input(/Note/).value).toBe('Sună după ora 16.');
    });
  });

  it('sends the same customer under the same key until they are saved, and changed ones under another', async () => {
    const user = await openNew();
    await user.type(input('Numele persoanei sau al firmei'), 'Ion Popescu');
    await user.click(save());
    const lost = await nextRequest('POST', CUSTOMERS);
    loseConnection(lost);
    await screen.findByRole('alert');

    await user.click(save());
    const again = await nextRequest('POST', CUSTOMERS);
    expect(keyOf(again)).toBe(keyOf(lost));
    loseConnection(again);
    await screen.findByRole('alert');

    await user.type(input(/Telefon/), '0722 000 111');
    await user.click(save());
    expect(keyOf(await nextRequest('POST', CUSTOMERS))).not.toBe(keyOf(lost));
  });

  it('sends people to the list before they save a new customer twice', async () => {
    const user = await openNew();
    await user.type(input('Numele persoanei sau al firmei'), 'Ion Popescu');
    await user.click(save());
    loseConnection(await nextRequest('POST', CUSTOMERS));

    const notice = await screen.findByRole('alert');
    expect(textOf(notice)).toContain('Verifică în lista de clienți dacă apare deja');
    const list = screen.getByRole('link', { name: /Deschide lista de clienți/ });
    expect(list.getAttribute('target')).toBe('_blank');
    expect(input('Numele persoanei sau al firmei').value).toBe('Ion Popescu');
  });
});
