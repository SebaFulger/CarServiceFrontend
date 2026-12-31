import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { loseConnection, nextRequest, queryOf, refuse } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, drawn, openApp, textOf } from '../../../testing/open-app';
import {
  APPOINTMENT,
  calendarOf,
  MESSAGE,
  NO_RECORDS,
  OIL_DUE,
  pageOf,
  READER,
  SENDING,
  VEHICLE,
} from '../../../testing/records';
import {
  Appointment,
  Customer,
  CustomerMessage,
  Maintenance,
  NoticeKind,
  Role,
  Vehicle,
} from '../../core/api/models';

const VEHICLE_URL = '/api/v1/vehicles/vehicle-logan';
const PLAN = `${VEHICLE_URL}/maintenance`;
const OIL_PLAN = `${PLAN}/template-oil`;
const CALENDAR = '/api/v1/appointments';

const NO_PAPERS: Partial<Vehicle> = {
  inspectionExpiresOn: undefined,
  insuranceExpiresOn: undefined,
  roadTaxExpiresOn: undefined,
};

function due(name: string, rest: Partial<Maintenance>): Maintenance {
  return {
    ...{ ownInterval: false, lastDoneOn: '2026-01-10', estimated: false, version: 1 },
    jobTemplate: { id: `template-${name}`, name },
    ...rest,
  };
}

describe('what is coming up for a car', () => {
  beforeEach(() => {
    // Half past midnight in Romania, and still the day before in UTC. The insurance ends today.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T22:30:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function open(as: Role, vehicle: Partial<Vehicle> = {}): Promise<UserEvent> {
    const user = await openApp('/vehicles/vehicle-logan', { as });
    (await nextRequest('GET', VEHICLE_URL)).flush({ ...VEHICLE, ...vehicle });
    (await nextRequest('GET', '/api/v1/service-records')).flush(NO_RECORDS);
    await screen.findByRole('heading', { name: 'Urmează' });
    return user;
  }

  async function openWith(
    items: readonly Maintenance[],
    {
      as = 'MECHANIC',
      vehicle = NO_PAPERS,
      visits = [],
    }: { as?: Role; vehicle?: Partial<Vehicle>; visits?: readonly Appointment[] } = {},
  ): Promise<UserEvent> {
    const user = await open(as, vehicle);
    (await nextRequest('GET', PLAN)).flush({ items });
    (await nextRequest('GET', CALENDAR)).flush(calendarOf(visits));
    if (items.length > 0) {
      await screen.findByText(items[0].jobTemplate.name);
    }
    return user;
  }

  /** Each line without what can be done about it. */
  function lines(): string[] {
    const section = screen.getByRole('heading', { name: 'Urmează' }).closest('app-upcoming-work');
    return within(section as HTMLElement)
      .getAllByRole('term')
      .map((term) => `${textOf(term)}: ${textOf(term.nextElementSibling ?? term)}`);
  }

  it('puts the papers among the work, the earliest first, and what nobody can date last', async () => {
    await openWith(
      [
        OIL_DUE,
        due('Distribuție', { nextDueKm: 140000 }),
        due('Frână', { nextDueOn: '2027-01-10', dueOn: '2027-01-10' }),
      ],
      { vehicle: {} },
    );

    expect(lines()).toEqual([
      'ITP: a expirat pe 21 dec. 2026',
      'RCA: până pe 22 dec. 2026',
      'Frână: pe 10 ian. 2027',
      'Rovinietă: până pe 30 iun. 2027',
      'Schimb ulei: la 152.380 km sau pe 18 dec. 2027Cam pe 3 aug. 2027, după cum a mers până acum.',
      'Distribuție: la 140.000 km',
    ]);
  });

  it('puts the appointments among them, with their time, mechanic and state, and leads there', async () => {
    const visit = (day: string, rest: Partial<Appointment> = {}) => ({
      ...{ ...APPOINTMENT, id: `visit-${day}`, day },
      ...rest,
    });
    const paper = { ...NO_PAPERS, inspectionExpiresOn: '2027-01-12' };
    await openWith([due('Frână', { nextDueOn: '2027-01-20', dueOn: '2027-01-20' })], {
      vehicle: paper,
      visits: [
        visit('2026-12-22', { status: 'DONE' }),
        visit('2026-12-23', { status: 'CANCELLED' }),
        visit('2026-12-24', { status: 'NO_SHOW' }),
        visit('2027-01-12'),
        visit('2027-02-02', { status: 'REQUESTED', mechanic: undefined }),
      ],
    });

    expect(await screen.findByText('Vlad Stănescu')).toBeTruthy();
    expect(lines()).toEqual([
      'Programare: marți, 12 ianuarie 2027, ora 10:00 ConfirmatăVlad Stănescu',
      'ITP: până pe 12 ian. 2027',
      'Frână: pe 20 ian. 2027',
      'Programare: marți, 2 februarie 2027, ora 10:00 CerutăFără mecanic',
    ]);
    expect(
      screen.getAllByRole('link', { name: /ora 10:00$/ }).map((link) => link.getAttribute('href')),
    ).toEqual(['/appointments/visit-2027-01-12', '/appointments/visit-2027-02-02']);
  });

  it('asks for the appointments of this car for a year', async () => {
    await open('READ_ONLY');

    expect(queryOf(await nextRequest('GET', CALENDAR))).toEqual({
      vehicleId: 'vehicle-logan',
      from: '2026-12-22',
      to: '2027-12-22',
    });
  });

  it.each<[string, Partial<Maintenance>, string]>([
    [
      'today',
      { nextDueOn: '2026-12-22', dueOn: '2026-12-22' },
      'pe 22 dec. 2026Este de făcut acum.',
    ],
    [
      'a day ago',
      { nextDueOn: '2026-12-21', dueOn: '2026-12-21' },
      'pe 21 dec. 2026A trecut de 1 zi.',
    ],
    [
      '12 days ago',
      { nextDueOn: '2026-12-10', dueOn: '2026-12-10' },
      'pe 10 dec. 2026A trecut de 12 zile.',
    ],
    // The night in which the clocks change is an hour shorter or longer.
    [
      'months ago',
      { nextDueOn: '2026-03-01', dueOn: '2026-03-01' },
      'pe 1 mar. 2026A trecut de 296 de zile.',
    ],
    [
      'before today, as far as anybody can tell',
      { nextDueKm: 150000, dueOn: '2026-12-01', estimated: true },
      'la 150.000 kmProbabil a trecut, după cum a mers până acum.',
    ],
    ['nobody knows when', {}, 'Nu știm când: lipsesc kilometrii de atunci.'],
  ])('says it in words when it was due %s', async (_when, rest, text) => {
    await openWith([due('Ulei', rest)]);

    expect(lines()).toEqual([`Ulei: ${text}`]);
  });

  it('says what will be here when there is nothing yet', async () => {
    await openWith([]);

    expect(await screen.findByText(/^Nimic încă\./)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Adaugă ce urmează' }).getAttribute('href')).toBe(
      '/vehicles/vehicle-logan/maintenance/new',
    );
  });

  it('lets others only read', async () => {
    await openWith([OIL_DUE], { as: 'READ_ONLY' });

    expect(screen.queryByRole('link', { name: 'Adaugă ce urmează' })).toBeNull();
    expect(screen.queryByRole('link', { name: /^Alt interval/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Nu mai aminti/ })).toBeNull();
  });

  it('shows the papers also when the rest could not be loaded, and tries again', async () => {
    const user = await open('MECHANIC');
    loseConnection(await nextRequest('GET', PLAN));
    loseConnection(await nextRequest('GET', CALENDAR));
    expect(await screen.findAllByRole('alert')).toHaveLength(1);

    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    expect(lines()).toHaveLength(3);
    (await nextRequest('GET', PLAN)).flush({ items: [OIL_DUE] });
    (await nextRequest('GET', CALENDAR)).flush(calendarOf([]));
    await waitFor(() => {
      expect(lines()).toHaveLength(4);
    });
  });

  it('stops reminding after a question, and says that it begins again by itself', async () => {
    const user = await openWith([OIL_DUE]);
    expect(
      screen.getByRole('link', { name: 'Alt interval: Schimb ulei' }).getAttribute('href'),
    ).toBe('/vehicles/vehicle-logan/maintenance/template-oil/interval');
    expect(
      screen.getByRole('link', { name: 'Făcut în altă parte: Schimb ulei' }).getAttribute('href'),
    ).toBe('/vehicles/vehicle-logan/maintenance/template-oil/done');

    await user.click(screen.getByRole('button', { name: 'Nu mai aminti: Schimb ulei' }));
    const question = await screen.findByRole('alertdialog', {
      name: 'Nu mai amintim de „Schimb ulei” la CJ 12 STF?',
    });
    expect(textOf(question)).toContain('Amintim din nou după următoarea lucrare de acest fel.');
    await user.click(within(question).getByRole('button', { name: 'Nu mai aminti' }));
    (await nextRequest('DELETE', OIL_PLAN)).flush(null);
    (await nextRequest('GET', PLAN)).flush({ items: [] });

    expect(await screen.findByText(/^Nimic încă\./)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Urmează' }));
    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toBe('Nu mai amintim de „Schimb ulei”.');
    });
  });

  it('says why it could not stop, and keeps the line', async () => {
    const user = await openWith([OIL_DUE]);
    await user.click(screen.getByRole('button', { name: 'Nu mai aminti: Schimb ulei' }));
    const question = await screen.findByRole('alertdialog');
    await user.click(within(question).getByRole('button', { name: 'Nu mai aminti' }));
    refuse(await nextRequest('DELETE', OIL_PLAN), 403, 'FORBIDDEN');

    expect(textOf(await screen.findByRole('alert'))).toContain('Rolul tău nu îți permite');
    expect(lines()).toHaveLength(1);
  });

  it('has the same in a menu on a phone', async () => {
    usePhone();
    const user = await openWith([OIL_DUE]);
    await user.click(screen.getByRole('button', { name: 'Mai multe pentru Schimb ulei' }));
    const menu = await screen.findByRole('dialog', { name: 'Schimb ulei' });
    expect(within(menu).getAllByRole('button').map(textOf)).toEqual([
      'Alt interval',
      'Făcut în altă parte',
      'Nu mai aminti',
      'Renunță',
    ]);

    await user.click(within(menu).getByRole('button', { name: 'Făcut în altă parte' }));
    await waitFor(() => {
      expect(address()).toBe('/vehicles/vehicle-logan/maintenance/template-oil/done');
    });
  });

  describe('and what its customer knows of it', () => {
    const PAPERS: Partial<Vehicle> = {
      inspectionExpiresOn: '2027-01-20',
      insuranceExpiresOn: '2027-02-10',
      roadTaxExpiresOn: '2027-03-24',
    };

    async function openKnown(
      messages: readonly CustomerMessage[],
      {
        customer = {},
        notices = SENDING.notices,
        totalItems,
      }: {
        customer?: Partial<Customer>;
        notices?: readonly NoticeKind[];
        totalItems?: number;
      } = {},
      items: readonly Maintenance[] = [],
    ): Promise<string[]> {
      await openWith(items, { vehicle: PAPERS });
      (await nextRequest('GET', '/api/v1/customers/customer-stefan')).flush({
        ...READER,
        ...customer,
      });
      (await nextRequest('GET', '/api/v1/shop/settings')).flush({
        ...SENDING,
        notices: [...notices],
      });
      const asked = await nextRequest('GET', '/api/v1/messages');
      expect(queryOf(asked)).toEqual({ customerId: 'customer-stefan', size: '100' });
      asked.flush(pageOf(messages, { totalItems }));
      await drawn();
      return lines();
    }

    const about = (rest: Partial<CustomerMessage>): CustomerMessage => ({
      ...{ ...MESSAGE, aboutOn: '2027-01-20', sentAt: '2026-12-21T08:00:00Z' },
      ...rest,
    });

    it('says what was told, and when the rest will be', async () => {
      expect(await openKnown([about({ channel: 'SMS' })])).toEqual([
        'ITP: până pe 20 ian. 2027Clientul știe, SMS pe 21 dec. 2026.',
        'RCA: până pe 10 feb. 2027Clientul află pe 11 ian. 2027, prin email.',
        'Rovinietă: până pe 24 mar. 2027Clientul află pe 22 feb. 2027, prin email.',
      ]);
    });

    it('counts one that has arrived before one that nobody knows about', async () => {
      const lost = about({ id: 'lost', status: 'UNKNOWN' });
      const [inspection] = await openKnown([lost, about({ channel: 'PHONE' })]);

      expect(inspection).toBe('ITP: până pe 20 ian. 2027Clientul știe, telefon pe 21 dec. 2026.');
    });

    it.each<[string, CustomerMessage, string]>([
      [
        'may not have arrived',
        about({ status: 'UNKNOWN' }),
        'Trimis prin email pe 21 dec. 2026. Nu știm dacă a ajuns. Sună clientul.',
      ],
      [
        'waits',
        about({ status: 'WAITING', sentAt: undefined, dueAt: '2026-12-23T08:00:00Z' }),
        'Clientul află pe 23 dec. 2026, prin email.',
      ],
      ['did not leave', about({ status: 'SKIPPED', reason: 'RESTORED' }), ''],
      [
        'was about the day before it was corrected',
        about({ aboutOn: '2027-01-19' }),
        'Clientul află în curând, prin email.',
      ],
      [
        'was about another car',
        about({ vehicle: { ...VEHICLE, id: 'vehicle-other' } }),
        'Clientul află în curând, prin email.',
      ],
    ])('is not mistaken about a message that %s', async (_what, message, text) => {
      const [inspection] = await openKnown([message]);

      expect(inspection).toBe(`ITP: până pe 20 ian. 2027${text}`);
    });

    it.each<[string, Parameters<typeof openKnown>[1]]>([
      ['they have not agreed', { customer: { emailConsentAt: undefined } }],
      ['the shop does not send them', { notices: ['APPOINTMENT'] }],
      ['there are more messages than it knows', { totalItems: 101 }],
    ])('promises nothing when %s', async (_why, known) => {
      const found = await openKnown([], known);

      expect(found[0]).toBe('ITP: până pe 20 ian. 2027');
      expect(found[1]).toBe('RCA: până pe 10 feb. 2027');
    });

    it('knows which time of the work a message was about', async () => {
      const told = (id: string, createdAt: string) =>
        about({
          ...{ id, createdAt, kind: 'MAINTENANCE', aboutOn: '2027-01-10', sentAt: undefined },
          jobTemplate: { id: `template-${id}`, name: id },
        });
      const found = await openKnown(
        [told('Ulei', '2026-12-20T08:00:00Z'), told('Frână', '2026-01-10T08:00:00Z')],
        {},
        [
          due('Ulei', { nextDueOn: '2027-01-10', dueOn: '2027-01-10' }),
          due('Frână', { nextDueKm: 140000, dueOn: '2027-04-10', estimated: true }),
        ],
      );

      expect(found).toContain('Ulei: pe 10 ian. 2027Clientul știe, email pe 20 dec. 2026.');
      expect(found.at(-1)).toMatch(/^Frână: .*Clientul află cam pe 27 mar\. 2027, prin email\.$/);
    });
  });
});
