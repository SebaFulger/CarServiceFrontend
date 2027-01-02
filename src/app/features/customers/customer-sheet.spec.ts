import { screen, waitFor, within } from '@testing-library/dom';
import { loseConnection, nextRequest, queryOf, refuse } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, drawn, openApp, linesOf, textOf } from '../../../testing/open-app';
import { CUSTOMER, MESSAGE, NO_VEHICLES, pageOf, VEHICLE } from '../../../testing/records';
import {
  Customer,
  CustomerMessage,
  CustomerReach,
  MessageReason,
  MessageStatus,
  Role,
} from '../../core/api/models';

const CUSTOMER_URL = '/api/v1/customers/customer-stefan';
const ARCHIVED: Customer = { ...CUSTOMER, archivedAt: '2026-12-20T08:00:00Z', version: 7 };

describe('CustomerSheet', () => {
  async function open(as: Role, customer = CUSTOMER, vehicles = pageOf([VEHICLE])) {
    const user = await openApp('/customers/customer-stefan', { as });
    (await nextRequest('GET', CUSTOMER_URL)).flush(customer);
    const cars = await nextRequest('GET', '/api/v1/vehicles');
    expect(queryOf(cars)).toMatchObject({ customerId: 'customer-stefan', page: '0' });
    cars.flush(vehicles);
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

  it('lists their cars, and starts a new one for them', async () => {
    const user = await open('MECHANIC', CUSTOMER, pageOf([VEHICLE], { totalItems: 21 }));

    const car = await screen.findByRole('link', { name: /CJ 12 STF.*Dacia Logan MCV/s });
    expect(car.getAttribute('href')).toBe('/vehicles/vehicle-logan');
    expect(textOf(car)).not.toContain('Țurcanu');
    await user.click(screen.getByRole('button', { name: 'Pagina următoare' }));
    await waitFor(() => {
      expect(address()).toBe('/customers/customer-stefan?page=2');
    });

    await user.click(screen.getByRole('link', { name: 'Mașină nouă' }));
    (await nextRequest('GET', CUSTOMER_URL)).flush(CUSTOMER);
    expect(await screen.findByText('Ștefan Țurcanu')).toBeTruthy();
    expect(address()).toBe('/vehicles/new?customerId=customer-stefan');
  });

  it('says so when there is no car yet, and offers none for someone in the archive', async () => {
    await open('MECHANIC', ARCHIVED, NO_VEHICLES);

    expect(await screen.findByText('Nicio mașină încă.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Mașină nouă' })).toBeNull();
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

  it('lets only an owner hand over or erase the data', async () => {
    await open('OWNER');
    expect(screen.getByRole('button', { name: 'Descarcă datele clientului' })).toBeTruthy();
    const erase = screen.getByRole('link', { name: 'Șterge definitiv clientul' });
    expect(erase.getAttribute('href')).toBe('/customers/customer-stefan/erase');
  });

  it('says nothing about the data to a mechanic', async () => {
    await open('MECHANIC');

    expect(screen.queryByRole('heading', { name: 'Datele personale' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Șterge definitiv clientul' })).toBeNull();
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

  describe('and the messages', () => {
    const MESSAGES = '/api/v1/messages';

    async function answer(messages: readonly CustomerMessage[], totalItems?: number) {
      const request = await nextRequest('GET', MESSAGES);
      request.flush(pageOf(messages, { totalItems }));
      return queryOf(request);
    }

    async function lines(): Promise<string[]> {
      await waitFor(() => {
        expect(document.querySelector('app-message-rows')).not.toBeNull();
      });
      return linesOf(document.querySelectorAll('app-message-rows li'));
    }

    it('lists them with what became of each, in words', async () => {
      await open('READ_ONLY');
      let count = 0;
      const failed = (reason: MessageReason, status: MessageStatus = 'SKIPPED') => ({
        ...{ ...MESSAGE, id: `${reason} ${String(count++)}`, reason, status },
        ...{ recipient: undefined, sentAt: undefined },
      });
      const query = await answer([
        MESSAGE,
        {
          ...{ ...MESSAGE, id: 'call', kind: 'MAINTENANCE', channel: 'PHONE' },
          ...{ jobTemplate: { id: 'template-oil', name: 'Schimb ulei' }, recipient: undefined },
          by: { id: 'user-vlad', fullName: 'Vlad Stănescu' },
        },
        { ...MESSAGE, id: 'unknown', status: 'UNKNOWN', vehicle: undefined },
        { ...failed('ADDRESS_REFUSED', 'FAILED'), recipient: 'gresit@posta.test' },
        { ...failed('ADDRESS_REFUSED', 'FAILED'), channel: 'SMS', recipient: '0264 555 018' },
        failed('SHOP_LIMIT'),
        { ...failed('SHOP_LIMIT'), channel: 'SMS' },
        failed('NOT_ALLOWED'),
        failed('CHANGED'),
        failed('RESTORED'),
      ]);

      expect(query).toEqual({ customerId: 'customer-stefan', size: '5' });
      expect(await lines()).toEqual([
        'ITP, 11 feb. 2027CJ 12 STF Email trimis pe 12 ian. 2027, 10:00 stefan.turcanu@posta.test',
        'Schimb ulei, 11 feb. 2027CJ 12 STF Vlad Stănescu a vorbit cu clientul pe 12 ian. 2027, 10:00',
        'ITP, 11 feb. 2027 Nu știm dacă a ajuns. Sună clientul. stefan.turcanu@posta.test · 12 ian. 2027, 10:00',
        'ITP, 11 feb. 2027CJ 12 STF Adresa nu primește mesaje. Verific-o și sună clientul. gresit@posta.test · 12 ian. 2027, 00:00',
        'ITP, 11 feb. 2027CJ 12 STF Numărul nu primește SMS-uri. Verifică-l și sună clientul. 0264 555 018 · 12 ian. 2027, 00:00',
        'ITP, 11 feb. 2027CJ 12 STF Nu a plecat: service-ul trimisese deja prea multe mesaje în ziua aceea. Sună clientul. 12 ian. 2027, 00:00',
        'ITP, 11 feb. 2027CJ 12 STF Nu a plecat: limita pentru SMS-uri sau pentru mesaje era atinsă. Sună clientul. 12 ian. 2027, 00:00',
        'ITP, 11 feb. 2027CJ 12 STF Nu a plecat: service-ul nu putea trimite mesaje atunci. Sună clientul. 12 ian. 2027, 00:00',
        'ITP, 11 feb. 2027CJ 12 STF Nu a mai plecat, pentru că între timp s-a schimbat ceva. 12 ian. 2027, 00:00',
        'ITP, 11 feb. 2027CJ 12 STF Nu a plecat: datele au fost readuse dintr-o copie și nu știm dacă îl primise deja. Sună clientul. 12 ian. 2027, 00:00',
      ]);
    });

    it('shows the newest first, and more on request', async () => {
      const user = await open('MECHANIC');
      await answer([MESSAGE], 120);
      expect(await screen.findByText('120 de mesaje')).toBeTruthy();

      await user.click(screen.getByRole('button', { name: 'Vezi mai multe' }));
      expect(await answer([MESSAGE], 120)).toMatchObject({ size: '100' });
      expect(await screen.findByText('Mai vechi de atât nu se văd aici.')).toBeTruthy();
    });

    it('says so when there are none, and can be tried again', async () => {
      const user = await open('MECHANIC');
      loseConnection(await nextRequest('GET', MESSAGES));
      await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
      await answer([]);

      expect(await screen.findByText('Niciun mesaj încă.')).toBeTruthy();
    });

    it.each<[string, Partial<Customer>, CustomerReach, string]>([
      [
        'that they have stopped them',
        { smsConsentAt: undefined, messagesStoppedAt: '2027-03-02T22:30:00Z' },
        { barrier: 'STOPPED' },
        'A acceptat: Nimic încă A oprit mesajele pe 3 mar. 2027.',
      ],
      [
        'why nothing reaches them although they have agreed',
        {},
        { barrier: 'SMS_OFF' },
        'A acceptat: SMS despre mașină, din 1 dec. 2026Nu primește mesaje: a acceptat numai SMS, iar SMS-urile nu sunt pornite acum.',
      ],
      [
        'once that a number of another kind gets no SMS',
        { phone: '0264 555 018' },
        { barrier: 'NO_MOBILE_NUMBER' },
        'A acceptat: SMS despre mașină, din 1 dec. 2026Nu primește mesaje: a acceptat numai SMS, iar numărul nu este de mobil din România.',
      ],
      [
        'that a number of another kind gets no SMS, although emails arrive',
        { phone: '0264 555 018', emailConsentAt: '2026-12-01T08:00:00Z' },
        { channel: 'EMAIL' },
        'A acceptat: SMS despre mașină, din 1 dec. 2026Email despre mașină, din 1 dec. 2026SMS-urile ajung doar la numere de mobil din România, ca 0744 123 456.',
      ],
      [
        'that somebody with the same address wants none',
        {},
        { channel: 'SMS', addressStoppedAt: '2027-03-02T22:30:00Z' },
        'A acceptat: SMS despre mașină, din 1 dec. 2026Cineva cu aceeași adresă a oprit mesajele pe 3 mar. 2027. Lasă acordul doar dacă ți-a cerut omul.',
      ],
      [
        'nothing of that where there is no consent to keep',
        { smsConsentAt: undefined },
        { barrier: 'NO_CONSENT', addressStoppedAt: '2027-03-02T22:30:00Z' },
        'A acceptat: Nimic încă',
      ],
      [
        'nothing where all is well',
        {},
        { channel: 'SMS' },
        'A acceptat: SMS despre mașină, din 1 dec. 2026',
      ],
    ])('says next to the consents %s', async (_what, rest, reach, text) => {
      await open('MECHANIC', { ...CUSTOMER, ...rest });
      (await nextRequest('GET', `${CUSTOMER_URL}/reach`)).flush(reach);

      await waitFor(() => {
        expect(facts()).toContain(text);
      });
    });

    it('does not promise a message in a few minutes while all of them are paused', async () => {
      await open('MECHANIC');
      (await nextRequest('GET', `${CUSTOMER_URL}/reach`)).flush({ barrier: 'PAUSED' });
      await answer([{ ...MESSAGE, status: 'WAITING', dueAt: undefined, sentAt: undefined }]);

      expect(await screen.findByText(/^Așteaptă: mesajele sunt oprite o vreme/)).toBeTruthy();
      expect(screen.queryByText('Pleacă în câteva minute.')).toBeNull();
    });

    it.each<[string, CustomerReach | undefined, string]>([
      ['that leaves', { channel: 'EMAIL' }, 'Pleacă în câteva minute.'],
      ['of a shop that is blocked', { barrier: 'BLOCKED_BY_PLATFORM' }, 'Nu pleacă acum.'],
      ['of a shop with a premium number', { barrier: 'PREMIUM_NUMBER' }, 'Nu pleacă acum.'],
      ['of which nobody can say whether it leaves', undefined, 'Așteaptă să plece.'],
    ])('says of a message %s only what is true', async (_what, reach, text) => {
      await open('MECHANIC');
      const question = await nextRequest('GET', `${CUSTOMER_URL}/reach`);
      if (reach === undefined) {
        loseConnection(question);
      } else {
        question.flush(reach);
      }
      await answer([{ ...MESSAGE, status: 'WAITING', dueAt: undefined, sentAt: undefined }]);

      expect(await screen.findByText(text)).toBeTruthy();
      expect(screen.queryAllByText(/^Pleacă/)).toHaveLength(reach?.channel === undefined ? 0 : 1);
    });

    it('does not guess why, as long as there is no answer', async () => {
      await open('MECHANIC');
      loseConnection(await nextRequest('GET', `${CUSTOMER_URL}/reach`));
      await drawn();

      expect(facts()).toContain('A acceptat: SMS despre mașină, din 1 dec. 2026');
    });
  });
});
