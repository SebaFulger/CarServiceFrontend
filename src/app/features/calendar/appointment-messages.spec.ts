import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { loseConnection, nextRequest, queryOf } from '../../../testing/api';
import { openApp, linesOf, textOf } from '../../../testing/open-app';
import { APPOINTMENT, MESSAGE, pageOf, READER, SENDING } from '../../../testing/records';
import {
  ApiShopSettings,
  Appointment,
  Customer,
  CustomerMessage,
  Role,
} from '../../core/api/models';

const ONE = '/api/v1/appointments/appointment-1';
const MESSAGES = '/api/v1/messages';
const SETTINGS_URL = '/api/v1/shop/settings';
const CUSTOMER_URL = '/api/v1/customers/customer-stefan';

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

interface Known {
  readonly as?: Role;
  readonly appointment?: Partial<Appointment>;
  readonly messages?: readonly CustomerMessage[];
  readonly customer?: Partial<Customer>;
  readonly settings?: Partial<ApiShopSettings>;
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
    messages = [],
    customer = {},
    settings = {},
  }: Known): Promise<UserEvent> {
    const user = await openApp('/appointments/appointment-1', { as });
    const shown = { ...APPOINTMENT, ...appointment };
    (await nextRequest('GET', ONE)).flush(shown);
    const asked = await nextRequest('GET', MESSAGES);
    expect(queryOf(asked)).toEqual({ appointmentId: 'appointment-1', size: '100' });
    asked.flush(pageOf(messages));
    (await nextRequest('GET', SETTINGS_URL)).flush({ ...SENDING, ...settings });
    if (shown.customer !== undefined) {
      (await nextRequest('GET', CUSTOMER_URL)).flush({ ...READER, ...customer });
    }
    return user;
  }

  /** The line that stands there after saving. */
  async function outlook(): Promise<string> {
    const heading = await screen.findByRole('heading', { name: 'Ce a aflat clientul' });
    const place = heading.closest<HTMLElement>('app-appointment-messages') ?? document.body;
    return textOf(within(place).getByRole('status'));
  }

  it.each<[string, Known, string]>([
    [
      'right after it was booked',
      { messages: [WAITING] },
      'Clientul primește un email în câteva minute.',
    ],
    [
      'by SMS',
      { messages: [{ ...WAITING, channel: 'SMS' }] },
      'Clientul primește un SMS în câteva minute.',
    ],
    [
      'after hours',
      { messages: [{ ...WAITING, dueAt: '2027-01-12T07:00:00Z' }] },
      'Clientul primește un email pe 12 ian. 2027, 09:00.',
    ],
    [
      'as long as it is not promised',
      { appointment: { status: 'REQUESTED' } },
      'Clientul primește un email după ce confirmi programarea.',
    ],
    [
      'without their consent',
      { customer: { emailConsentAt: undefined } },
      'Clientul nu primește mesaje: nu și-a dat acordul. Sună-l.0744 118 203',
    ],
    [
      'after they have stopped the messages',
      { customer: { emailConsentAt: undefined, messagesStoppedAt: '2027-01-03T08:00:00Z' } },
      'Clientul nu primește mesaje: le-a oprit chiar el. Sună-l.0744 118 203',
    ],
    [
      'without an address',
      { customer: { email: undefined } },
      'Clientul nu primește mesaje: a acceptat email, dar nu are o adresă. Sună-l.0744 118 203',
    ],
    [
      'with consent for SMS only, on a server without them',
      { customer: { emailConsentAt: undefined, smsConsentAt: '2026-12-01T08:00:00Z' } },
      'Clientul nu primește mesaje: a acceptat numai SMS, iar SMS-urile nu sunt pornite pe acest server. Sună-l.0744 118 203',
    ],
    [
      'when the shop has switched them off',
      { settings: { notices: ['INSPECTION'] } },
      'Clientul nu primește mesaje: cele despre programări sunt oprite. Sună-l.0744 118 203',
    ],
    [
      'when nobody from the list comes',
      {
        appointment: {
          ...{ vehicle: undefined, customer: undefined },
          ...{ contactName: 'Radu Pop', contactPhone: '0755 111 222' },
        },
      },
      'Clientul nu primește mesaje: programarea nu are un client din listă. Sună-l.0755 111 222',
    ],
    [
      'when the messages were switched on after it was booked',
      {},
      'Clientul nu a primit niciun mesaj despre programarea asta. Sună-l.0744 118 203',
    ],
    [
      'when it was cancelled before they heard of it',
      { appointment: { status: 'CANCELLED' }, messages: [WAITING] },
      'Clientul nu a primit niciun mesaj despre programare, așa că nu îi scriem nici despre anulare. Sună-l.0744 118 203',
    ],
    [
      'when it was cancelled after they had heard of it',
      { appointment: { status: 'CANCELLED' }, messages: [WAITING, NOTICE] },
      'Clientul primește un email în câteva minute.',
    ],
  ])('is said in one line %s', async (_when, known, text) => {
    await open(known);

    expect(await outlook()).toBe(text);
  });

  it('leads an owner to where the messages are switched on', async () => {
    await open({ as: 'OWNER', settings: { notices: [] } });

    expect(
      (await screen.findByRole('link', { name: 'Mesaje către clienți' })).getAttribute('href'),
    ).toBe('/shop/settings');
  });

  it('lists what was sent, and what became of it', async () => {
    await open({
      messages: [
        { ...NOTICE, id: 'b', kind: 'APPOINTMENT_REMINDER', status: 'UNKNOWN' },
        NOTICE,
        { ...WAITING, id: 'c', kind: 'APPOINTMENT_REMINDER', dueAt: '2027-01-11T09:00:00Z' },
      ],
    });

    await screen.findByText('Email trimis pe 8 ian. 2027, 10:05');
    const lines = linesOf(document.querySelectorAll('app-message-rows li'));
    expect(lines).toEqual([
      'Programare, cu o zi înainte, 12 ian. 2027 Nu știm dacă a ajuns. Sună clientul. stefan.turcanu@posta.test · 8 ian. 2027, 10:05',
      'Programare, 12 ian. 2027 Email trimis pe 8 ian. 2027, 10:05 stefan.turcanu@posta.test',
      'Programare, cu o zi înainte, 12 ian. 2027 Pleacă pe 11 ian. 2027, 11:00, dacă nu se schimbă nimic până atunci.',
    ]);
    expect(await outlook()).toBe('');
  });

  it('says nothing about one that has passed', async () => {
    await open({ appointment: { day: '2027-01-11', startTime: '09:00', endTime: '10:00' } });

    await waitFor(() => {
      TestBed.inject(HttpTestingController).verify();
    });
    expect(screen.queryByRole('heading', { name: 'Ce a aflat clientul' })).toBeNull();
  });

  it('can be asked for again when it did not arrive', async () => {
    const user = await openApp('/appointments/appointment-1', { as: 'MECHANIC' });
    (await nextRequest('GET', ONE)).flush(APPOINTMENT);
    loseConnection(await nextRequest('GET', MESSAGES));

    expect(await screen.findByText(/^Nu am putut afla ce știe clientul\./)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    await nextRequest('GET', MESSAGES);
  });

  it('does not show what was true before a change while it asks again', async () => {
    const user = await open({ appointment: { status: 'REQUESTED' } });
    expect(await outlook()).toMatch(/după ce confirmi/);
    await user.click(screen.getByRole('button', { name: 'Confirmă' }));
    const confirmed = { ...APPOINTMENT, version: 4 };
    (await nextRequest('PUT', ONE)).flush(confirmed);
    (await nextRequest('GET', ONE)).flush(confirmed);

    const messages = await nextRequest('GET', MESSAGES);
    await waitFor(() => {
      expect(screen.queryByText(/Clientul/)).toBeNull();
    });
    messages.flush(pageOf([WAITING]));
    (await nextRequest('GET', SETTINGS_URL)).flush(SENDING);
    (await nextRequest('GET', CUSTOMER_URL)).flush(READER);
    expect(await outlook()).toBe('Clientul primește un email în câteva minute.');
  });

  describe('is said before it is cancelled', () => {
    it.each<[string, Known, string]>([
      ['who has heard of it', { messages: [NOTICE] }, 'Clientul primește un email că s-a anulat.'],
      [
        'who may have heard of it',
        { messages: [{ ...NOTICE, status: 'UNKNOWN' }] },
        'Clientul primește un email că s-a anulat.',
      ],
      [
        'who has not heard of it yet',
        { messages: [WAITING] },
        'Clientul nu a primit niciun mesaj despre programare, așa că nu îi scriem nici despre anulare. Sună-l.',
      ],
      [
        'who has stopped the messages since',
        {
          messages: [NOTICE],
          customer: { emailConsentAt: undefined, messagesStoppedAt: '2027-01-09T08:00:00Z' },
        },
        'Clientul nu primește mesaje: le-a oprit chiar el. Sună-l.',
      ],
      [
        'who should have come by now',
        {
          messages: [NOTICE],
          appointment: { day: '2027-01-11', startTime: '09:00', endTime: '10:00' },
        },
        'Clientul nu primește niciun mesaj, pentru că ora a trecut.',
      ],
    ])('to a customer %s', async (_who, known, text) => {
      const user = await open(known);
      await waitFor(() => {
        TestBed.inject(HttpTestingController).verify();
      });
      await user.click(await screen.findByRole('button', { name: 'Anulează' }));

      const question = await screen.findByRole('alertdialog');
      expect(textOf(question)).toContain(`Ora se eliberează. ${text}`);
    });
  });
});
