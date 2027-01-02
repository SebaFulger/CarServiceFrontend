import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { bodyOf, nextRequest } from '../../../testing/api';
import { CHANGE, FakeOutbox, NEW_JOB, WAITING_PHOTO } from '../../../testing/fake-outbox';
import { usePhone } from '../../../testing/media';
import { address, drawn, mistakeIn, openApp, textOf } from '../../../testing/open-app';
import { pageOf, PHOTO, RECORD, VEHICLE } from '../../../testing/records';
import { Role, ServiceRecord } from '../../core/api/models';
import { OUTBOX } from '../../core/device/outbox';
import { ServerClock } from '../../core/device/server-clock';

const RECORDS = '/api/v1/service-records';
const VEHICLES = '/api/v1/vehicles';
const FILES = '/api/v1/attachments';
const LOGOUT = '/api/v1/auth/logout';
/** What the phone answers for a job that waits. Only the server adds up. */
const LINES = RECORD.lines.map((line) => ({ ...line, lineTotal: 0 }));
const ON_PHONE: ServiceRecord = { ...RECORD, id: 'waiting-1', lines: LINES, total: 0 };

describe('a phone with something to send', () => {
  let outbox: FakeOutbox;

  beforeEach(() => {
    usePhone();
    outbox = new FakeOutbox();
    TestBed.overrideProvider(OUTBOX, { useValue: outbox });
  });

  async function openJob(record: ServiceRecord = ON_PHONE, as: Role = 'MECHANIC') {
    const user = await openApp(`/service-records/${record.id}`, { as });
    (await nextRequest('GET', `${RECORDS}/${record.id}`)).flush(record);
    (await nextRequest('GET', FILES)).flush(pageOf([{ ...PHOTO, id: 'waiting-2' }]));
    await screen.findByRole('heading', { name: 'Manoperă și piese' });
    return user;
  }

  it('says on every page how much waits, and how much of it needs a person', async () => {
    outbox.entries.set([NEW_JOB, { ...CHANGE, state: 'stopped' }]);
    await openApp('/account', { as: 'MECHANIC' });

    expect(await screen.findByText(/^De trimis: 2\. Te așteaptă pe tine: 1\./)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Vezi' }).getAttribute('href')).toBe('/outbox');
    outbox.entries.set([]);
    await waitFor(() => {
      expect(screen.queryByText(/^De trimis/)).toBeNull();
    });
  });

  it('shows no amount of a job that the server has not added up', async () => {
    outbox.entries.set([NEW_JOB, WAITING_PHOTO]);
    await openJob();

    const main = textOf(screen.getByRole('main'));
    expect(main).toContain('Salvată pe telefon. Pleacă singură când ai semnal.');
    expect(main).toContain('Totalul vine după trimitere');
    expect(main).toContain('Ulei 5W30 Piesă, 5 × 83,00 lei');
    expect(main).not.toContain('0,00 lei Total');
    expect(main).not.toMatch(/(^|\s)0,00/);
    // Its photo waits as well, and there is nothing to give a customer yet.
    expect(await screen.findAllByText('De trimis')).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: 'Pentru client' })).toBeNull();
  });

  it('moves to the address of the server once the job has arrived', async () => {
    outbox.entries.set([NEW_JOB]);
    await openJob();

    outbox.sent.next({ from: 'waiting-1', to: 'record-oil' });

    (await nextRequest('GET', `${RECORDS}/record-oil`)).flush(RECORD);
    expect(address()).toBe('/service-records/record-oil');
  });

  it('brings a change up to date when it has been sent', async () => {
    outbox.entries.set([CHANGE]);
    await openJob({ ...RECORD, lines: LINES, total: 0 });
    expect(screen.getByText(/^Modificările sunt pe telefon/)).toBeTruthy();

    outbox.entries.set([]);

    (await nextRequest('GET', `${RECORDS}/record-oil`)).flush(RECORD);
    expect(await screen.findByText('640,00 lei')).toBeTruthy();
  });

  it('does not let anyone change what may have arrived already', async () => {
    outbox.entries.set([{ ...NEW_JOB, editable: false }]);
    await openJob();

    expect(screen.queryByRole('button', { name: 'Mai multe acțiuni' })).toBeNull();
    outbox.entries.set([NEW_JOB]);
    expect(await screen.findByRole('button', { name: 'Mai multe acțiuni' })).toBeTruthy();
  });

  it('shows what a colleague had written until it is closed', async () => {
    outbox.replaced.set([
      { recordId: 'record-oil', field: 'description', text: 'Doar ulei' },
      { recordId: 'record-oil', field: 'mileageKm', text: '142390' },
      { recordId: 'record-other', field: 'warrantyNote', text: '6 luni' },
    ]);
    const user = await openJob(RECORD);

    expect(screen.getByText('Doar ulei')).toBeTruthy();
    expect(screen.getByText('142.390 km')).toBeTruthy();
    expect(screen.queryByText('6 luni')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Am înțeles' }));

    await waitFor(() => {
      expect(screen.queryByText('Doar ulei')).toBeNull();
    });
  });

  it('marks it in the lists', async () => {
    outbox.entries.set([NEW_JOB]);
    await openApp('/service-records', { as: 'MECHANIC' });
    (await nextRequest('GET', RECORDS)).flush(pageOf([ON_PHONE, RECORD]));

    const [first, second] = (await screen.findAllByRole('link', { name: RECORD.description })).map(
      (link) => textOf(link.closest('li') ?? link),
    );
    expect(first).toContain('De trimis');
    expect(first).not.toContain(' lei');
    expect(second).toContain('640,00 lei');
    expect(second).not.toContain('De trimis');
  });

  it('opens a refused job with its mistakes marked, and sends it again', async () => {
    outbox.entries.set([
      {
        ...NEW_JOB,
        state: 'stopped',
        problem: {
          code: 'VALIDATION_FAILED',
          fieldErrors: [{ field: 'description', code: 'TOO_LONG', message: '' }],
        },
      },
    ]);
    const user = await openApp('/service-records/waiting-1/edit', { as: 'MECHANIC' });
    (await nextRequest('GET', `${RECORDS}/waiting-1`)).flush(ON_PHONE);

    const work = await screen.findByLabelText<HTMLTextAreaElement>('Ce s-a lucrat');
    await waitFor(() => {
      expect(mistakeIn(work)).toBeTruthy();
    });
    expect(screen.getByText(/^Datele nu au fost acceptate/)).toBeTruthy();
    expect(textOf(screen.getByRole('main'))).not.toContain('la ultima salvare');
    await user.clear(work);
    await user.type(work, 'Schimb ulei');
    await user.click(screen.getByRole('button', { name: 'Salvează lucrarea' }));
    expect(bodyOf(await nextRequest('PUT', `${RECORDS}/waiting-1`))).toMatchObject({
      description: 'Schimb ulei',
    });
  });

  it('asks an owner for the reason when the mileage was refused later', async () => {
    outbox.entries.set([
      {
        ...NEW_JOB,
        state: 'stopped',
        problem: {
          code: 'MILEAGE_CONFLICT',
          fieldErrors: [{ field: 'mileageKm', code: 'OUT_OF_ORDER', message: '' }],
        },
      },
    ]);
    await openApp('/service-records/waiting-1/edit', { as: 'OWNER' });
    (await nextRequest('GET', `${RECORDS}/waiting-1`)).flush(ON_PHONE);

    expect(await screen.findByLabelText(/^De ce/)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says that it is on the phone to someone who has already left the form', async () => {
    const user = await openApp('/vehicles/vehicle-logan/service-records/new', { as: 'MECHANIC' });
    (await nextRequest('GET', `${VEHICLES}/vehicle-logan`)).flush(VEHICLE);
    await user.type(await screen.findByLabelText('Kilometraj'), '142380');
    await user.type(screen.getByLabelText('Ce s-a lucrat'), 'Schimb ulei');
    await user.click(screen.getByRole('button', { name: 'Salvează lucrarea' }));
    const create = await nextRequest('POST', RECORDS);
    await user.click(screen.getByRole('link', { name: /^Înapoi/ }));
    await user.click(await screen.findByRole('button', { name: 'Pleacă' }));
    await drawn();

    outbox.entries.set([NEW_JOB]);
    create.flush(ON_PHONE);

    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toBe(
        'Salvată pe telefon. Pleacă singură când ai semnal.',
      );
    });
  });

  describe('when its owner signs out', () => {
    async function leave() {
      const user = await openApp('/account', { as: 'MECHANIC' });
      await user.click(await screen.findByRole('button', { name: 'Ieși din cont' }));
      return user;
    }

    it('leaves at once if nothing waits', async () => {
      await leave();

      expect(await nextRequest('POST', LOGOUT)).toBeTruthy();
    });

    it('sends everything first if they want that', async () => {
      outbox.entries.set([NEW_JOB, WAITING_PHOTO]);
      const user = await leave();
      const question = await screen.findByRole('dialog', {
        name: 'Încă de trimis: 2 lucrări sau poze',
      });

      await user.click(within(question).getByRole('button', { name: 'Trimite acum' }));

      expect(await nextRequest('POST', LOGOUT)).toBeTruthy();
      expect(outbox.sendAll).toHaveBeenCalledOnce();
    });

    it('stays if not everything could be sent, and says so', async () => {
      outbox.entries.set([NEW_JOB]);
      outbox.sendAll.mockResolvedValue(false);
      const user = await leave();

      await user.click(await screen.findByRole('button', { name: 'Trimite acum' }));

      expect(textOf(await screen.findByRole('alert'))).toMatch(/^Nu a plecat tot/);
      expect(address()).toBe('/account');
    });

    it('stays if only photos are left that cannot be sent now, and says what leaving means', async () => {
      outbox.entries.set([{ ...WAITING_PHOTO, isHeldUp: true }]);
      outbox.sendAll.mockResolvedValue(false);
      const user = await leave();

      await user.click(await screen.findByRole('button', { name: 'Trimite acum' }));

      const reason = textOf(await screen.findByRole('alert'));
      expect(reason).toMatch(/nu se pot trimite acum, deși ai semnal.*Dacă ieși, se șterg/);
      expect(address()).toBe('/account');
    });

    it('speaks of no photos when the phone cannot read what is left', async () => {
      outbox.entries.set([NEW_JOB]);
      outbox.sendAll.mockImplementation(() => {
        outbox.entries.set([]);
        return Promise.resolve(false);
      });
      const user = await leave();

      await user.click(await screen.findByRole('button', { name: 'Trimite acum' }));

      expect(textOf(await screen.findByRole('alert'))).toMatch(/^Nu a plecat tot/);
    });

    it('leaves without the rest only if they say so', async () => {
      outbox.entries.set([NEW_JOB]);
      const user = await leave();
      const question = await screen.findByRole('dialog', {
        name: 'Încă de trimis: 1 lucrare sau poză',
      });

      await user.click(within(question).getByRole('button', { name: 'Șterge și ieși din cont' }));

      expect(await nextRequest('POST', LOGOUT)).toBeTruthy();
      expect(outbox.sendAll).not.toHaveBeenCalled();
    });
  });
});

it('asks for the day by the clock of the server', async () => {
  // The clock of this phone is a day ahead.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T10:00:00Z') });
  try {
    TestBed.overrideProvider(ServerClock, {
      useValue: { now: () => Date.parse('2026-12-21T10:00:00Z') },
    });
    await openApp('/service-records/new', { as: 'MECHANIC' });

    const day = await screen.findByLabelText<HTMLInputElement>('Data');
    expect(day.value).toBe('2026-12-21');
    expect(day.max).toBe('2026-12-21');
  } finally {
    vi.useRealTimers();
  }
});
