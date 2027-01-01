import { fireEvent, screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, nextRequest, refuse } from '../../../testing/api';
import { address, mistakeIn, openApp, textOf } from '../../../testing/open-app';
import { SENDING, SETTINGS, SHOP } from '../../../testing/records';
import { ApiShopSettings, Shop } from '../../core/api/models';
import { LanguageCode } from '../../core/i18n/language';

const URL = '/api/v1/shop/settings';

describe('the settings of the shop', () => {
  async function open(
    settings: ApiShopSettings = SETTINGS,
    { shop = {}, language }: { shop?: Partial<Shop>; language?: LanguageCode } = {},
  ): Promise<UserEvent> {
    const user = await openApp('/shop/settings', { as: 'OWNER', language });
    (await nextRequest('GET', URL)).flush(settings);
    (await nextRequest('GET', '/api/v1/shop')).flush({ ...SHOP, ...shop });
    await screen.findByRole('checkbox', { name: language === 'en' ? 'Monday' : 'luni' });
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
    user.click(screen.getByRole('button', { name: 'Salvează setările' }));

  it('has a line for each day, from Monday, and times only for those that are open', async () => {
    await open();

    expect(
      within(screen.getByRole('group', { name: 'Programul service-ului' }))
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
      expect(document.querySelector('ion-toast')?.message).toBe('Setările au fost salvate.');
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

  describe('for messages to customers', () => {
    const KINDS = ['Programări', 'ITP', 'RCA', 'Rovinietă', 'Lucrări care se repetă'];
    const box = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name });
    const group = () => screen.getByRole('group', { name: 'Mesaje către clienți' });
    /** What a customer reads, below the box. */
    const sentencesOf = (name: string) => {
      const about = document.getElementById(box(name).getAttribute('aria-describedby') ?? '');
      return [...(about?.querySelectorAll('blockquote') ?? [])].map(textOf);
    };

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T08:00:00Z') });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('has everything off at first, and says who would get them', async () => {
      await open();

      expect(KINDS.map((name) => box(name).checked)).toEqual([false, false, false, false, false]);
      const text = textOf(group());
      expect(text).toContain(
        'Primesc mesaje doar clienții care au spus da. Se bifează pe pagina clientului.',
      );
      expect(text).toContain('SMS-urile nu sunt pornite pe acest server.');
      expect(screen.queryByText('Întâi pune telefonul service-ului.')).toBeNull();
    });

    it('shows each of them as a customer gets it', async () => {
      await open();

      expect(sentencesOf('Programări')).toEqual([
        'Te așteptăm vineri 29.01.2027 la 10:00 cu B123ABC.',
        'Te așteptăm mâine, 29.01.2027, la 10:00 cu B123ABC.',
        'Programarea pentru B123ABC s-a mutat pe vineri 29.01.2027 la 10:00.',
        'Programarea din 29.01.2027, ora 10:00, pentru B123ABC este anulată.',
      ]);
      expect(sentencesOf('ITP')).toEqual(['ITP-ul mașinii B123ABC expiră pe 29.01.2027.']);
      expect(sentencesOf('RCA')).toEqual(['RCA-ul mașinii B123ABC expiră pe 29.01.2027.']);
      expect(sentencesOf('Rovinietă')).toEqual(['Rovinieta mașinii B123ABC expiră pe 29.01.2027.']);
      expect(sentencesOf('Lucrări care se repetă')).toEqual([
        'B123ABC se apropie de Schimb ulei (29.01.2027 sau 152.500 km).',
        'B123ABC a trecut de Schimb ulei (25.12.2026).',
      ]);
    });

    it('shows a whole email, with the name of the shop as the server cleans it', async () => {
      await open(SETTINGS, {
        shop: { name: 'Auto-Moto.ro  S.R.L.', phone: '0744/118.203', address: 'Str. Fabricii 12' },
      });

      const details = screen.getByText('Vezi un email întreg').closest('details');
      expect(details).not.toBeNull();
      expect([...(details?.querySelectorAll('dd') ?? [])].map(textOf)).toEqual([
        'Auto-Moto ro S R L prin CarService',
        'Service-ul nu are un email, așa că nu ajung la tine.',
        'ITP-ul mașinii B123ABC expiră pe 29.01.2027.',
      ]);
      expect(
        [...(details?.querySelectorAll('.mail p') ?? [])].map(({ textContent }) =>
          textContent.trim(),
        ),
      ).toEqual([
        'ITP-ul mașinii B123ABC expiră pe 29.01.2027.',
        'Auto-Moto ro S R L\nStr Fabricii 12, Cluj-Napoca\nTel 0744 118 203',
        'Primești acest mesaj pentru că i-ai spus service-ului Auto-Moto ro S R L că îți poate scrie pe email. Dacă nu mai vrei: https://…/m#…',
      ]);
    });

    it.each<[LanguageCode, 'RO' | 'EN', string, string]>([
      ['en', 'RO', 'ITP inspection', 'ITP-ul mașinii B123ABC expiră pe 29.01.2027.'],
      ['ro', 'EN', 'ITP', 'The ITP inspection of B123ABC expires on 29 Jan 2027.'],
    ])('shows them in the language of the shop to an owner who reads %s', async (...row) => {
      const [language, ofShop, name, sentence] = row;
      await open(SETTINGS, { shop: { language: ofShop }, language });

      expect(sentencesOf(name)).toEqual([sentence]);
      expect(screen.getAllByText(sentence)[0].lang).toBe(ofShop.toLowerCase());
    });

    it('counts the SMS of the month, also on a server that sends none', async () => {
      await open({ ...SETTINGS, sms: { available: false, used: 38, limit: 100 } });

      expect(textOf(group())).toMatch(
        /38 din 100 SMS-uri luna aceasta\. ?SMS-urile nu sunt pornite pe acest server\. Pleacă doar emailuri\./,
      );
    });

    it('counts nothing where there is nothing to use', async () => {
      await open({ ...SETTINGS, sms: { available: false, used: 0, limit: 0 } });

      expect(textOf(group())).toContain('SMS-urile nu sunt pornite pe acest server.');
      expect(textOf(group())).not.toContain('luna aceasta');
    });

    it.each([
      [38, 'Un SMS lung se numără ca două.'],
      [
        100,
        'Limita a fost atinsă. Până pe 1 ian. 2027, cine a acceptat și email primește email, iar ceilalți nu primesc nimic.',
      ],
    ])('says what it means that %i of 100 are used', async (used, meaning) => {
      await open({ ...SETTINGS, sms: { available: true, used, limit: 100 } });

      const text = textOf(group());
      expect(text).toContain(`${String(used)} din 100 SMS-uri luna aceasta. ${meaning}`);
      expect(text).not.toContain('SMS-urile nu sunt pornite');
    });

    it('switches on what was ticked, and nothing else', async () => {
      const user = await open();
      await user.click(box('Rovinietă'));
      await user.click(box('Programări'));
      await save(user);

      expect(bodyOf(await nextRequest('PUT', URL))).toMatchObject({
        notices: ['APPOINTMENT', 'ROAD_TAX'],
        version: -1,
      });
    });

    it('needs the phone of the shop first, and leads there', async () => {
      await open(SETTINGS, { shop: { phone: undefined } });

      expect(KINDS.map((name) => box(name).disabled)).toEqual([true, true, true, true, true]);
      expect(
        screen
          .getByRole('link', { name: 'Întâi pune telefonul service-ului.' })
          .getAttribute('href'),
      ).toBe('/shop/edit');
    });

    it('can only be switched off as long as calls to the shop cost extra', async () => {
      await open(
        { ...SENDING, notices: ['INSPECTION'], barrier: 'PREMIUM_NUMBER' },
        { shop: { phone: '0900 123 456' } },
      );

      expect([box('ITP').disabled, box('RCA').disabled]).toEqual([false, true]);
      expect(textOf(group())).toContain('Cu un astfel de număr nu pleacă niciun mesaj.');
      expect(
        screen.getByRole('link', { name: 'Schimbă telefonul service-ului' }).getAttribute('href'),
      ).toBe('/shop/edit');
    });

    it('can still be switched off when the phone is gone', async () => {
      const user = await open(
        { ...SENDING, notices: ['INSPECTION'] },
        { shop: { phone: undefined } },
      );
      expect([box('ITP').disabled, box('RCA').disabled]).toEqual([false, true]);
      await user.click(box('ITP'));
      await save(user);

      expect(bodyOf(await nextRequest('PUT', URL))).toMatchObject({ notices: [] });
    });

    it('says so when the phone was deleted meanwhile, and keeps the ticks', async () => {
      const user = await open();
      await user.click(box('ITP'));
      await save(user);
      refuse(await nextRequest('PUT', URL), 400, 'VALIDATION_FAILED', {
        fields: { notices: 'INVALID_VALUE' },
      });

      expect(textOf(await screen.findByRole('alert'))).toBe(
        'Mesajele nu se pot porni: service-ul are nevoie de un telefon care nu începe cu 090.',
      );
      expect(box('ITP').checked).toBe(true);
    });
  });
});
