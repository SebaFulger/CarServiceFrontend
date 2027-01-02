import { fireEvent, screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, nextRequest, refuse } from '../../../testing/api';
import { address, mistakeIn, openApp, textOf } from '../../../testing/open-app';
import { SENDING, SETTINGS, SHOP } from '../../../testing/records';
import { ApiShopSettings, MessageExamples, NoticeKind, Shop } from '../../core/api/models';
import { LanguageCode } from '../../core/i18n/language';

const URL = '/api/v1/shop/settings';
const EXAMPLES_URL = `${URL}/messages`;

const example = (notice: NoticeKind, sentence: string): MessageExamples['items'][number] => ({
  notice,
  subject: sentence,
  email: `${sentence}\n\nAtelier Nord\nTel 0264 555 018\n\nDacă nu mai vrei: https://carservice.ro/m#xxx\n`,
  sms: `Atelier Nord: ${sentence} Stop: https://carservice.ro/m#xxx`,
});
const EXAMPLES: MessageExamples = {
  senderName: 'Atelier Nord prin CarService',
  items: [
    example('APPOINTMENT', 'Te așteptăm vineri.'),
    example('APPOINTMENT', 'Programarea este anulată.'),
    example('INSPECTION', 'ITP-ul expiră.'),
    example('INSURANCE', 'RCA-ul expiră.'),
    example('ROAD_TAX', 'Rovinieta expiră.'),
    example('MAINTENANCE', 'Se apropie schimbul de ulei.'),
  ],
};

describe('the settings of the shop', () => {
  async function open(
    settings: ApiShopSettings = SETTINGS,
    { shop = {}, language }: { shop?: Partial<Shop>; language?: LanguageCode } = {},
  ): Promise<UserEvent> {
    const user = await openApp('/shop/settings', { as: 'OWNER', language });
    (await nextRequest('GET', URL)).flush(settings);
    (await nextRequest('GET', '/api/v1/shop')).flush({ ...SHOP, ...shop });
    (await nextRequest('GET', EXAMPLES_URL)).flush(EXAMPLES);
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
      expect(text).toContain('SMS-urile nu sunt pornite acum.');
      expect(screen.queryByText('Întâi pune telefonul service-ului.')).toBeNull();
    });

    it('shows each of them in the words of the server, also as an SMS', async () => {
      await open();

      expect(KINDS.map(sentencesOf)).toEqual([
        ['Te așteptăm vineri.', 'Programarea este anulată.'],
        ['ITP-ul expiră.'],
        ['RCA-ul expiră.'],
        ['Rovinieta expiră.'],
        ['Se apropie schimbul de ulei.'],
      ]);
      const texts = screen.getByText('Cum arată ca SMS', {
        selector: '[aria-label$="Programări"]',
      });
      expect(
        [...(texts.closest('details')?.querySelectorAll('blockquote') ?? [])].map(textOf),
      ).toEqual([
        'Atelier Nord: Te așteptăm vineri. Stop: https://carservice.ro/m#xxx',
        'Atelier Nord: Programarea este anulată. Stop: https://carservice.ro/m#xxx',
      ]);
    });

    it('shows a whole email', async () => {
      await open(SETTINGS, { shop: { email: 'nord@posta.test' } });

      const details = screen.getByText('Vezi un email întreg').closest('details');
      expect([...(details?.querySelectorAll('dd') ?? [])].map(textOf)).toEqual([
        'Atelier Nord prin CarService',
        'nord@posta.test',
        'ITP-ul expiră.',
      ]);
      expect(details?.querySelector('.mail')?.textContent).toBe(
        'ITP-ul expiră.\n\nAtelier Nord\nTel 0264 555 018\n\nDacă nu mai vrei: https://carservice.ro/m#xxx\n',
      );
    });

    it.each<[LanguageCode, 'RO' | 'EN']>([
      ['en', 'RO'],
      ['ro', 'EN'],
    ])('says to a screen reader that reads %s which language they are in', async (...row) => {
      const [language, ofShop] = row;
      await open(SETTINGS, { shop: { language: ofShop }, language });

      for (const words of document.querySelectorAll<HTMLElement>('blockquote, .mail')) {
        expect(words.lang).toBe(ofShop.toLowerCase());
      }
      expect(document.querySelectorAll('blockquote')).toHaveLength(12);
    });

    it('says so when they could not be loaded, and tries again', async () => {
      const user = await openApp('/shop/settings', { as: 'OWNER' });
      (await nextRequest('GET', URL)).flush(SETTINGS);
      (await nextRequest('GET', '/api/v1/shop')).flush(SHOP);
      refuse(await nextRequest('GET', EXAMPLES_URL), 500, 'INTERNAL_ERROR');

      expect(await screen.findByText(/^Nu am putut încărca mesajele așa cum/)).toBeTruthy();
      expect(day('luni').checked).toBe(true);
      expect(sentencesOf('ITP')).toEqual([]);
      await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
      (await nextRequest('GET', EXAMPLES_URL)).flush(EXAMPLES);
      await waitFor(() => {
        expect(sentencesOf('ITP')).toEqual(['ITP-ul expiră.']);
      });
    });

    it('says that a platform admin has stopped them, and where to read why', async () => {
      await open({ ...SENDING, barrier: 'BLOCKED_BY_PLATFORM' });

      expect(textOf(group())).toContain(
        'Administratorul platformei a oprit mesajele service-ului către clienți. Motivul este în jurnal.',
      );
      expect(screen.getByRole('link', { name: 'Vezi jurnalul' }).getAttribute('href')).toBe(
        '/audit-log',
      );
      // What they have chosen counts again once the messages may leave.
      expect(KINDS.map((name) => box(name).disabled)).toEqual([false, false, false, false, false]);
    });

    it('says that they are paused for all shops, and whom to call meanwhile', async () => {
      await open({ ...SENDING, barrier: 'PAUSED' });

      expect(textOf(group())).toContain(
        'Mesajele către clienți sunt oprite o vreme, pentru toate service-urile.',
      );
      expect(screen.getByRole('link', { name: 'Vezi pe cine suni' }).getAttribute('href')).toBe(
        '/due',
      );
      // Appointments are not in that list.
      expect(textOf(group())).toContain('și pe cei cu programare în zilele astea');
      expect(screen.getByRole('link', { name: 'Vezi calendarul' }).getAttribute('href')).toBe(
        '/calendar',
      );
    });

    it('counts the SMS until the day that the server says, also on a server that sends none', async () => {
      await open({
        ...SETTINGS,
        sms: { available: false, used: 38, limit: 100, countedUntil: '2027-01-08' },
      });

      expect(textOf(group())).toMatch(
        /38 din 100 SMS-uri până pe 8 ian\. 2027\. ?SMS-urile nu sunt pornite acum\. Pleacă doar emailuri\./,
      );
    });

    it('counts nothing where there is nothing to use', async () => {
      await open({
        ...SETTINGS,
        sms: { available: false, used: 0, limit: 0, countedUntil: '2027-01-08' },
      });

      expect(textOf(group())).toContain('SMS-urile nu sunt pornite acum.');
      expect(textOf(group())).not.toContain('SMS-uri până pe');
    });

    it.each([
      [38, 'Un SMS lung se numără ca două.'],
      [
        100,
        'Limita a fost atinsă. Până atunci, cine a acceptat și email primește email, iar ceilalți nu primesc nimic.',
      ],
    ])('says what it means that %i of 100 are used', async (used, meaning) => {
      await open({
        ...SETTINGS,
        sms: { available: true, used, limit: 100, countedUntil: '2027-01-08' },
      });

      const text = textOf(group());
      expect(text).toContain(`${String(used)} din 100 SMS-uri până pe 8 ian. 2027. ${meaning}`);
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
