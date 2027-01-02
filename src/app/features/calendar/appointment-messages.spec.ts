import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { loseConnection, nextRequest, queryOf } from '../../../testing/api';
import { openApp, linesOf, textOf } from '../../../testing/open-app';
import { APPOINTMENT, MESSAGE, pageOf } from '../../../testing/records';
import {
  AnnouncementOutlook,
  Appointment,
  AppointmentOutlook,
  CustomerMessage,
  MessageBarrier,
  Role,
} from '../../core/api/models';

const ONE = '/api/v1/appointments/appointment-1';
const MESSAGES = '/api/v1/messages';
const OUTLOOK = `${ONE}/outlook`;

const NOTICE: CustomerMessage = {
  ...MESSAGE,
  id: 'notice-1',
  kind: 'APPOINTMENT',
  aboutOn: '2027-01-12',
  createdAt: '2027-01-08T08:00:00Z',
  sentAt: '2027-01-08T08:05:00Z',
};
const WAITING: CustomerMessage = {
  ...NOTICE,
  id: 'notice-2',
  status: 'WAITING',
  recipient: undefined,
  createdAt: '2027-01-11T07:58:00Z',
  sentAt: undefined,
  dueAt: '2027-01-11T08:03:00Z',
};

/** In three minutes. */
const SOON = '2027-01-11T08:03:00Z';
const EMAIL_SOON: AnnouncementOutlook = {
  message: { news: 'CONFIRMED', channel: 'EMAIL', at: SOON },
};

interface Known {
  readonly as?: Role;
  readonly appointment?: Partial<Appointment>;
  readonly outlook?: Partial<AppointmentOutlook>;
  readonly messages?: readonly CustomerMessage[];
}

describe('what a customer hears of an appointment', () => {
  beforeEach(() => {
    // Monday, ten in Romania. The appointment is the next day at ten.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-11T08:00:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function open({
    as = 'MECHANIC',
    appointment = {},
    outlook = {},
    messages = [],
  }: Known): Promise<UserEvent> {
    const user = await openApp('/appointments/appointment-1', { as });
    const shown = { ...APPOINTMENT, ...appointment };
    (await nextRequest('GET', ONE)).flush(shown);
    (await nextRequest('GET', OUTLOOK)).flush({ now: {}, formerCustomers: [], ...outlook });
    if (shown.customer !== undefined) {
      const asked = await nextRequest('GET', MESSAGES);
      // Whoever had the appointment before has heard of it too.
      expect(queryOf(asked)).toEqual({
        ...{ appointmentId: 'appointment-1', customerId: 'customer-stefan', size: '100' },
      });
      asked.flush(pageOf(messages));
    }
    return user;
  }

  /** The lines that stand there after saving. */
  async function said(): Promise<string> {
    const heading = await screen.findByRole('heading', { name: 'Ce a aflat clientul' });
    const place = heading.closest<HTMLElement>('app-appointment-messages') ?? document.body;
    return textOf(within(place).getByRole('status'));
  }

  const message = (
    news: NonNullable<AnnouncementOutlook['message']>['news'],
    at = SOON,
  ): AnnouncementOutlook['message'] => ({ news, channel: 'SMS', at });
  const LATER = '2027-01-12T07:00:00Z';

  it.each<[string, Known, string]>([
    [
      'right after it was booked',
      { outlook: { now: EMAIL_SOON } },
      'Clientul primește un email în câteva minute.',
    ],
    [
      'by SMS, after hours',
      { outlook: { now: { message: message('MOVED', LATER) } } },
      'Clientul primește un SMS pe 12 ian. 2027, 09:00.',
    ],
    [
      'when only the reminder is still to come',
      { outlook: { now: { message: message('REMINDER', '2027-01-11T09:00:00Z') } } },
      'Îi amintim clientului printr-un SMS pe 11 ian. 2027, 11:00.',
    ],
    [
      'as long as it is not promised',
      { appointment: { status: 'REQUESTED' }, outlook: { ifConfirmed: EMAIL_SOON } },
      'Clientul primește un email după ce confirmi programarea.',
    ],
    [
      'when it is not promised, and nothing would come of it',
      {
        appointment: { status: 'REQUESTED' },
        outlook: { ifConfirmed: { barrier: 'NO_CONSENT' } },
      },
      'Clientul nu primește mesaje: nu și-a dat acordul. Sună-l.0744 118 203',
    ],
    [
      'when nobody from the list comes',
      {
        appointment: {
          ...{ vehicle: undefined, customer: undefined },
          ...{ contactName: 'Radu Pop', contactPhone: '0755 111 222' },
        },
        outlook: { now: { barrier: 'NO_CUSTOMER' } },
      },
      'Clientul nu primește mesaje: programarea nu are un client din listă. Sună-l.0755 111 222',
    ],
    [
      'when an evening change would be announced after the time that they count on',
      {
        appointment: { startTime: '11:00', endTime: '12:00' },
        outlook: {
          announced: { day: '2027-01-12', startTime: '08:30' },
          now: { message: message('MOVED', LATER), barrier: 'TOO_LATE' },
        },
      },
      'Clientul știe de programarea din 12 ian. 2027, ora 08:30. Clientul primește un SMS pe 12 ian. 2027, 09:00. Poate fi prea târziu. Sună clientul.0744 118 203',
    ],
    [
      'when nothing would come in time',
      { outlook: { now: { barrier: 'TOO_LATE' } } },
      'Un mesaj ar ajunge prea târziu. Sună clientul.0744 118 203',
    ],
    [
      'when the last message had no answer',
      { outlook: { now: { message: message('REMINDER', LATER), barrier: 'NO_ANSWER' } } },
      'Îi amintim clientului printr-un SMS pe 12 ian. 2027, 09:00. Nu știm dacă ultimul mesaj a ajuns. Sună clientul.0744 118 203',
    ],
    [
      'when no message has reached them',
      { outlook: { now: { barrier: 'NOT_TOLD' } } },
      'Clientul nu a primit niciun mesaj despre programarea asta. Sună-l.0744 118 203',
    ],
    [
      'when it was cancelled and they still count on it',
      {
        appointment: { status: 'CANCELLED' },
        outlook: {
          announced: { day: '2027-01-12', startTime: '10:00' },
          now: { barrier: 'NOT_TOLD' },
        },
      },
      'Clientul știe de programarea din 12 ian. 2027, ora 10:00. Clientul nu a primit niciun mesaj că s-a anulat. Sună-l.0744 118 203',
    ],
    [
      'when a newer server has a reason of its own',
      { outlook: { now: { barrier: 'ON_THE_MOON' as MessageBarrier } } },
      'Sună clientul.0744 118 203',
    ],
  ])('is said %s', async (_when, known, text) => {
    await open(known);

    expect(await said()).toBe(text);
  });

  it.each<[MessageBarrier, string]>([
    ['BLOCKED_BY_PLATFORM', 'administratorul platformei a oprit mesajele service-ului'],
    ['PAUSED', 'mesajele sunt oprite o vreme pentru toate service-urile'],
    ['PREMIUM_NUMBER', 'telefonul service-ului începe cu 090'],
    ['ARCHIVED', 'este în arhivă'],
    ['SWITCHED_OFF', 'cele despre programări sunt oprite'],
    ['STOPPED', 'le-a oprit chiar el'],
    ['ADDRESS_REFUSED', 'adresa sau numărul lui nu funcționează'],
    ['NO_MOBILE_NUMBER', 'a acceptat numai SMS, iar numărul nu este de mobil din România'],
    ['SMS_OFF', 'a acceptat numai SMS, iar SMS-urile nu sunt pornite acum'],
    ['NO_ADDRESS', 'lipsește emailul sau numărul pentru ce a acceptat'],
    ['LIMIT', 's-a atins limita de mesaje'],
  ])('says for %s why nothing comes, and that somebody has to call', async (barrier, why) => {
    await open({ outlook: { now: { barrier } } });

    expect(await said()).toBe(`Clientul nu primește mesaje: ${why}. Sună-l.0744 118 203`);
  });

  it('leads an owner to where the messages are switched on', async () => {
    await open({ as: 'OWNER', outlook: { now: { barrier: 'SWITCHED_OFF' } } });

    expect(
      (await screen.findByRole('link', { name: 'Mesaje către clienți' })).getAttribute('href'),
    ).toBe('/shop/settings');
  });

  it('names whoever had the appointment before and still counts on it', async () => {
    await open({
      outlook: {
        formerCustomers: [
          {
            customer: { id: 'customer-ana', name: 'Ana Pop', phone: '0722 555 018' },
            day: '2027-01-12',
          },
          { customer: { id: 'customer-radu', name: 'Radu Pop' }, day: '2027-01-13' },
        ],
      },
    });

    expect(await said()).toBe(
      'Ana Pop știe de programarea din 12 ian. 2027. Sună și spune-i că nu mai este valabilă. 0722 555 018 ' +
        'Radu Pop știe de programarea din 13 ian. 2027. Sună și spune-i că nu mai este valabilă.',
    );
    expect(screen.getByRole('link', { name: /0722 555 018/ }).getAttribute('href')).toBe(
      'tel:0722555018',
    );
  });

  it('lists what was sent, and leaves what waits to the line above', async () => {
    await open({
      outlook: { announced: { day: '2027-01-12', startTime: '10:00' } },
      messages: [
        { ...NOTICE, id: 'b', kind: 'APPOINTMENT_REMINDER', status: 'UNKNOWN' },
        NOTICE,
        WAITING,
      ],
    });

    await screen.findByText('Email trimis pe 8 ian. 2027, 10:05');
    expect(linesOf(document.querySelectorAll('app-message-rows li'))).toEqual([
      'Programare, cu o zi înainte, 12 ian. 2027 Nu știm dacă a ajuns. Sună clientul. stefan.turcanu@posta.test · 8 ian. 2027, 10:05',
      'Programare, 12 ian. 2027 Email trimis pe 8 ian. 2027, 10:05 stefan.turcanu@posta.test',
    ]);
    // They know the time that stands on the page.
    expect(await said()).toBe('');
  });

  it('says nothing where the server has nothing to say', async () => {
    await open({});

    await waitFor(() => {
      TestBed.inject(HttpTestingController).verify();
    });
    expect(screen.queryByRole('heading', { name: 'Ce a aflat clientul' })).toBeNull();
  });

  it('claims nothing without an answer, and can be asked for again', async () => {
    const user = await openApp('/appointments/appointment-1', { as: 'MECHANIC' });
    (await nextRequest('GET', ONE)).flush(APPOINTMENT);
    loseConnection(await nextRequest('GET', OUTLOOK));

    const line = await screen.findByText(/^Nu am putut afla ce știe clientul\./);
    expect(textOf(line.closest('app-appointment-messages') ?? document.body)).toBe(
      'Ce a aflat clientul Nu am putut afla ce știe clientul. Încearcă din nou',
    );
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    await nextRequest('GET', OUTLOOK);
  });

  it('asks again after a change, and does not show what was true before it', async () => {
    const user = await open({
      appointment: { status: 'REQUESTED' },
      outlook: { ifConfirmed: EMAIL_SOON },
    });
    expect(await said()).toMatch(/după ce confirmi/);
    await user.click(screen.getByRole('button', { name: 'Confirmă' }));
    const confirmed = { ...APPOINTMENT, version: 4 };
    (await nextRequest('PUT', ONE)).flush(confirmed);
    (await nextRequest('GET', ONE)).flush(confirmed);

    const outlook = await nextRequest('GET', OUTLOOK);
    await waitFor(() => {
      expect(screen.queryByText(/Clientul/)).toBeNull();
    });
    outlook.flush({ now: EMAIL_SOON, formerCustomers: [] });
    (await nextRequest('GET', MESSAGES)).flush(pageOf([WAITING]));
    expect(await said()).toBe('Clientul primește un email în câteva minute.');
  });

  describe('is said before it is cancelled', () => {
    it.each<[string, AnnouncementOutlook | undefined, string]>([
      [
        'who will hear of it',
        { message: message('CANCELLED') },
        'Ora se eliberează. Clientul primește un SMS în câteva minute că s-a anulat.',
      ],
      [
        'who will hear of it in the morning',
        { message: message('CANCELLED', LATER) },
        'Ora se eliberează. Clientul primește un SMS pe 12 ian. 2027, 09:00 că s-a anulat.',
      ],
      [
        'who would be at the door by then',
        { barrier: 'TOO_LATE' },
        'Ora se eliberează. Un mesaj ar ajunge prea târziu. Sună clientul.',
      ],
      [
        'who has never heard of it',
        { barrier: 'NOT_TOLD' },
        'Ora se eliberează. Clientul nu a primit niciun mesaj despre programare, așa că nu îi scriem nici despre anulare. Sună-l.',
      ],
      [
        'who has stopped the messages since',
        { barrier: 'STOPPED' },
        'Ora se eliberează. Clientul nu primește mesaje: le-a oprit chiar el. Sună-l.',
      ],
      ['about whom there is nothing to say', undefined, 'Ora se eliberează.'],
    ])('to a customer %s', async (_who, ifCancelled, text) => {
      const user = await open({ outlook: { ifCancelled } });
      await waitFor(() => {
        TestBed.inject(HttpTestingController).verify();
      });
      await user.click(await screen.findByRole('button', { name: 'Anulează' }));

      const question = await screen.findByRole('alertdialog');
      expect(textOf(question)).toContain(`${text}Păstreaz-o`);
    });

    it('that nobody knows, as long as there is no answer', async () => {
      const user = await openApp('/appointments/appointment-1', { as: 'MECHANIC' });
      (await nextRequest('GET', ONE)).flush(APPOINTMENT);
      await nextRequest('GET', OUTLOOK);
      await user.click(await screen.findByRole('button', { name: 'Anulează' }));

      expect(textOf(await screen.findByRole('alertdialog'))).toContain(
        'Nu știm acum dacă îi putem scrie clientului. Sună-l.',
      );
    });
  });
});
