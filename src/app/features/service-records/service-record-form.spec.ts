import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import {
  bodyOf,
  currentUser,
  keyOf,
  loseConnection,
  nextRequest,
  queryOf,
  refuse,
  sessionOf,
} from '../../../testing/api';
import { FakeOutbox } from '../../../testing/fake-outbox';
import { FakePageMemory } from '../../../testing/fake-page-memory';
import { address, drawn, mistakeIn, openApp, textOf } from '../../../testing/open-app';
import {
  APPOINTMENT,
  IOANA,
  NO_VEHICLES,
  pageOf,
  RECORD,
  TEAM,
  TEMPLATE,
  VEHICLE,
} from '../../../testing/records';
import { JobTemplate, Role, ServiceRecord, ServiceRecordItem } from '../../core/api/models';
import { Work } from '../../core/api/work';
import { OUTBOX, SHOWN } from '../../core/device/outbox';
import { PAGE_MEMORY } from '../../core/device/page-memory';

const RECORDS = '/api/v1/service-records';
const RECORD_URL = `${RECORDS}/record-oil`;
const VEHICLES = '/api/v1/vehicles';
const VEHICLE_URL = `${VEHICLES}/vehicle-logan`;
const TEMPLATES = '/api/v1/job-templates';
const USERS = '/api/v1/users';

const FROM_VEHICLE = '/vehicles/vehicle-logan/service-records/new';

describe('ServiceRecordForm', () => {
  beforeEach(() => {
    // Half past midnight in Romania, and still the day before in UTC.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T22:30:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function input(label: string | RegExp): HTMLInputElement {
    return screen.getByLabelText<HTMLInputElement>(label);
  }

  /** A field of one of the lines. */
  function inLine(number: number, label: string | RegExp): HTMLInputElement {
    const line = screen.getByRole('group', { name: `Rândul ${number}` });
    return within(line).getByLabelText<HTMLInputElement>(label);
  }

  async function press(user: UserEvent, name: string): Promise<void> {
    await user.click(screen.getByRole('button', { name }));
    await drawn();
  }

  function save(): HTMLElement {
    return screen.getByRole('button', { name: 'Salvează lucrarea' });
  }

  function pickDay(day: string): void {
    const date = input('Data');
    fireEvent.input(date, { target: { value: day } });
    fireEvent.blur(date);
  }

  async function openFromVehicle(as: Role = 'MECHANIC') {
    const user = await openApp(FROM_VEHICLE, { as });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    await screen.findByLabelText('Kilometraj');
    return user;
  }

  async function openEdit(as: Role, record = RECORD) {
    const user = await openApp('/service-records/record-oil/edit', { as });
    (await nextRequest('GET', RECORD_URL)).flush(record);
    await screen.findByLabelText('Kilometraj');
    return user;
  }

  async function fillIn(user: UserEvent): Promise<void> {
    await user.type(input('Kilometraj'), '142380');
    await user.type(input('Ce s-a lucrat'), 'Schimb ulei');
  }

  async function offerTemplates(templates: readonly JobTemplate[]): Promise<void> {
    (await nextRequest('GET', TEMPLATES)).flush(pageOf(templates));
  }

  it('records work on the car it was opened from, as done by the mechanic who types it', async () => {
    const user = await openFromVehicle();
    expect(screen.getByText('CJ 12 STF')).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Mașina' })).toBeNull();
    expect(screen.queryByLabelText('Cine a lucrat')).toBeNull();
    expect(input('Data').value).toBe('2026-12-22');
    expect(input('Data').max).toBe('2026-12-22');
    expect(screen.getByText('marți, 22 decembrie 2026')).toBeTruthy();

    await user.type(input('Kilometraj'), '142380');
    await user.type(input('Ce s-a lucrat'), 'Schimb ulei și filtre\nBucșe verificate ');
    await user.type(input(/Garanție/), ' 12 luni ');
    await user.click(screen.getByRole('radio', { name: 'În lucru' }));
    await press(user, 'Adaugă manoperă');
    await user.type(inLine(1, 'Descriere'), 'Manoperă');
    await user.clear(inLine(1, 'Cantitate'));
    await user.type(inLine(1, 'Cantitate'), '1,5');
    await user.type(inLine(1, /Preț/), '1980,5');
    await user.tab();
    expect(input('Kilometraj').value).toBe('142.380');
    expect(inLine(1, /Preț/).value).toBe('1.980,50');
    await user.click(save());

    const create = await nextRequest('POST', RECORDS);
    expect(bodyOf(create)).toEqual({
      vehicleId: 'vehicle-logan',
      mechanicId: 'user-ioana',
      serviceDate: '2026-12-22',
      mileageKm: 142380,
      description: 'Schimb ulei și filtre\nBucșe verificate',
      status: 'IN_PROGRESS',
      warrantyNote: '12 luni',
      jobTemplateIds: [],
      lines: [{ kind: 'LABOR', description: 'Manoperă', quantity: 1.5, unitPrice: 1980.5 }],
    });
    create.flush(RECORD);

    // The page of the work, because it has the total that the server has worked out.
    (await nextRequest('GET', RECORD_URL)).flush(RECORD);
    expect(address()).toBe('/service-records/record-oil');
    expect(await screen.findByText('640,00 lei')).toBeTruthy();
  });

  describe('opened from an appointment', () => {
    const PLANNED = '/api/v1/appointments/appointment-1';

    async function openPlanned(as: Role): Promise<UserEvent> {
      const user = await openApp(`${FROM_VEHICLE}?appointmentId=appointment-1`, { as });
      (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
      await screen.findByLabelText('Kilometraj');
      return user;
    }

    it('says what there is to do, begins the work and belongs to the appointment', async () => {
      const user = await openPlanned('MECHANIC');
      (await nextRequest('GET', PLANNED)).flush(APPOINTMENT);
      expect(
        await screen.findByText('Din programarea de marți, 12 ianuarie 2027, ora 10:00.'),
      ).toBeTruthy();
      expect(screen.getByText('De făcut: Zgomot la frână')).toBeTruthy();
      // The customer reads what was done, and the note is not for them.
      expect(input('Ce s-a lucrat').value).toBe('');
      expect(screen.getByRole<HTMLInputElement>('radio', { name: 'În lucru' }).checked).toBe(true);
      await fillIn(user);
      await user.click(save());

      expect(bodyOf(await nextRequest('POST', RECORDS))).toMatchObject({
        appointmentId: 'appointment-1',
        vehicleId: 'vehicle-logan',
        // Whoever begins it does it, whoever it was planned for.
        mechanicId: 'user-ioana',
        status: 'IN_PROGRESS',
      });
    });

    it('is of the mechanic it was planned for when an owner begins it, until they choose another', async () => {
      const user = await openPlanned('OWNER');
      (await nextRequest('GET', PLANNED)).flush(APPOINTMENT);
      (await nextRequest('GET', USERS)).flush(TEAM);
      await waitFor(() => {
        expect(input('Cine a lucrat').value).toBe('user-vlad');
      });
      await fillIn(user);
      await user.selectOptions(input('Cine a lucrat'), 'user-ioana');
      await user.click(save());

      expect(bodyOf(await nextRequest('POST', RECORDS))).toMatchObject({
        mechanicId: 'user-ioana',
      });
    });

    it('can be saved when nobody can say what was planned, as without a signal', async () => {
      const user = await openPlanned('MECHANIC');
      loseConnection(await nextRequest('GET', PLANNED));
      await fillIn(user);
      await user.click(save());

      expect(bodyOf(await nextRequest('POST', RECORDS))).toMatchObject({
        appointmentId: 'appointment-1',
      });
    });

    it('asks for the car if nobody knew it', async () => {
      await openApp('/service-records/new?appointmentId=appointment-1', { as: 'MECHANIC' });
      (await nextRequest('GET', PLANNED)).flush({ ...APPOINTMENT, vehicle: undefined });

      expect(await screen.findByRole('combobox', { name: 'Mașina' })).toBeTruthy();
    });
  });

  it('is done unless someone says otherwise, and may have no lines', async () => {
    const user = await openFromVehicle();
    await fillIn(user);
    await user.click(save());

    expect(bodyOf(await nextRequest('POST', RECORDS))).toMatchObject({ status: 'DONE', lines: [] });
  });

  it('never shows a total of its own', async () => {
    const user = await openEdit('MECHANIC');
    const total = screen.getByText('Total').parentElement ?? document.head;
    expect(textOf(total)).toBe(
      'Total640,00 lei la ultima salvare. Îl calculăm când salvezi lucrarea.',
    );

    await user.clear(inLine(2, 'Cantitate'));
    await user.type(inLine(2, 'Cantitate'), '10');

    expect(textOf(total)).toBe(
      'Total640,00 lei la ultima salvare. Îl calculăm când salvezi lucrarea.',
    );
  });

  it('lets an owner say who did the work, themselves at first', async () => {
    const user = await openFromVehicle('OWNER');
    const who = await screen.findByLabelText<HTMLSelectElement>('Cine a lucrat');
    expect(who.selectedOptions[0].textContent.trim()).toBe('Ioana Șerban');
    (await nextRequest('GET', USERS)).flush(TEAM);
    await screen.findByRole('option', { name: 'Mihai Rusu (dezactivat)' });
    expect(who.selectedOptions[0].textContent.trim()).toBe('Ioana Șerban');

    await user.selectOptions(who, 'user-vlad');
    await fillIn(user);
    await user.click(save());

    expect(bodyOf(await nextRequest('POST', RECORDS))).toMatchObject({ mechanicId: 'user-vlad' });
  });

  it('lets an owner go on without the list of colleagues', async () => {
    const user = await openFromVehicle('OWNER');
    loseConnection(await nextRequest('GET', USERS));

    expect(await screen.findByText(/Nu am putut încărca lista de colegi/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLSelectElement>('Cine a lucrat').value).toBe('user-ioana');
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('GET', USERS)).flush(TEAM);

    expect(await screen.findByRole('option', { name: 'Vlad Stănescu' })).toBeTruthy();
  });

  it('reads and writes numbers the English way in English', async () => {
    const user = await openApp(FROM_VEHICLE, { as: 'MECHANIC', language: 'en' });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    await user.type(await screen.findByLabelText('Mileage (km)'), '142,380');
    await user.type(input('Work done'), 'Oil change');
    await press(user, 'Add part');
    await user.type(input('Description'), 'Oil');
    await user.clear(input('Quantity'));
    await user.type(input('Quantity'), '4,3');
    await user.type(input('Unit price (RON)'), '1,980.5');
    await user.tab();
    expect(input('Quantity').value).toBe('4.3');
    expect(input('Unit price (RON)').value).toBe('1,980.50');
    await user.click(screen.getByRole('button', { name: 'Save work order' }));

    expect(bodyOf(await nextRequest('POST', RECORDS))).toMatchObject({
      mileageKm: 142380,
      lines: [{ quantity: 4.3, unitPrice: 1980.5 }],
    });
  });

  it('points at everything that is missing and starts with the first', async () => {
    const user = await openFromVehicle();
    await press(user, 'Adaugă piesă');

    await user.click(save());

    // The mileage, the work, and the description and the price of the line.
    expect(await screen.findAllByText('Completează acest câmp.')).toHaveLength(4);
    await waitFor(() => {
      expect(document.activeElement).toBe(input('Kilometraj'));
    });
  });

  it.each([
    ['142380 km', 'Scrie doar cifre.'],
    ['10000000', 'Scrie cel mult 9.999.999.'],
  ])('explains a mistake in the mileage: %s', async (typed, text) => {
    const user = await openFromVehicle();
    await user.type(input('Kilometraj'), typed);
    await user.tab();

    expect(await screen.findByText(text)).toBeTruthy();
    expect(input('Kilometraj').value).toBe(typed);
  });

  it.each([
    ['2026-12-23', 'Data nu poate fi în viitor.'],
    ['0202-12-22', 'Verifică anul.'],
    ['', 'Completează acest câmp.'],
  ])('refuses the day "%s"', async (day, text) => {
    await openFromVehicle();
    pickDay(day);

    expect(await screen.findByText(text)).toBeTruthy();
  });

  it('puts what the server refuses next to its field', async () => {
    const user = await openEdit('MECHANIC');
    await user.click(save());

    refuse(await nextRequest('PUT', RECORD_URL), 400, 'VALIDATION_FAILED', {
      fields: { serviceDate: 'IN_FUTURE' },
    });

    expect(await screen.findByText('Data nu poate fi în viitor.')).toBeTruthy();
    await waitFor(() => {
      expect(document.activeElement).toBe(input('Data'));
    });
  });

  it('puts what the server refuses in a line next to its field, whatever was removed before it', async () => {
    const user = await openEdit('MECHANIC');
    await press(user, 'Adaugă piesă');
    await user.type(inLine(3, 'Descriere'), 'Filtru');
    await user.type(inLine(3, /Preț/), '45');
    await press(user, 'Șterge rândul 1');
    await user.click(save());

    const update = await nextRequest('PUT', RECORD_URL);
    expect(bodyOf(update)).toMatchObject({
      lines: [{ description: 'Ulei 5W30' }, { description: 'Filtru' }],
    });
    refuse(update, 400, 'VALIDATION_FAILED', { fields: { 'lines[1].quantity': 'OUT_OF_RANGE' } });

    await waitFor(() => {
      expect(mistakeIn(inLine(2, 'Cantitate'))).toBe('Scrie un număr între 0,001 și 999999,999.');
      expect(document.activeElement).toBe(inLine(2, 'Cantitate'));
    });
    expect(mistakeIn(inLine(1, 'Cantitate'))).toBeUndefined();
  });

  it('says that the total is too large, which only the server knows, until a line changes', async () => {
    const user = await openEdit('MECHANIC');
    await user.click(save());
    refuse(await nextRequest('PUT', RECORD_URL), 400, 'VALIDATION_FAILED', {
      fields: { lines: 'OUT_OF_RANGE' },
    });

    const alert = await screen.findByRole('alert');
    expect(textOf(alert)).toBe('Totalul este prea mare. Verifică prețurile și cantitățile.');
    await waitFor(() => {
      expect(document.activeElement).toBe(alert);
    });
    await user.type(inLine(1, 'Cantitate'), '0');
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  it('takes no corrections while the work is being saved, and keeps all of them when that fails', async () => {
    const user = await openEdit('MECHANIC');
    await user.clear(inLine(2, /Preț/));
    await user.type(inLine(2, /Preț/), '45');
    await user.click(save());
    const update = await nextRequest('PUT', RECORD_URL);

    await user.type(inLine(2, /Preț/), '9');
    await user.type(input('Ce s-a lucrat'), ' și aer');
    await press(user, 'Șterge rândul 1');
    expect(inLine(2, /Preț/).value).toBe('45,00');
    expect(input('Ce s-a lucrat').value).toBe('Schimb ulei și filtre');

    loseConnection(update);
    await screen.findByRole('alert');
    await user.type(input('Ce s-a lucrat'), ' și aer');
    await user.click(save());
    expect(bodyOf(await nextRequest('PUT', RECORD_URL))).toMatchObject({
      description: 'Schimb ulei și filtre și aer',
      lines: [{ description: 'Manoperă' }, { description: 'Ulei 5W30', unitPrice: 45 }],
    });
  });

  it('corrects a colleague’s work without taking it over', async () => {
    const user = await openEdit('MECHANIC');
    expect(input('Kilometraj').value).toBe('142.380');
    expect(inLine(1, 'Cantitate').value).toBe('1,5');
    expect(inLine(2, /Preț/).value).toBe('83,00');

    await user.clear(input(/Garanție/));
    await user.click(save());

    const update = await nextRequest('PUT', RECORD_URL);
    expect(bodyOf(update)).toEqual({
      mechanicId: 'user-vlad',
      serviceDate: '2026-12-18',
      mileageKm: 142380,
      description: 'Schimb ulei și filtre',
      status: 'DONE',
      jobTemplateIds: ['template-oil'],
      lines: [
        { kind: 'LABOR', description: 'Manoperă', quantity: 1.5, unitPrice: 150 },
        { kind: 'PART', description: 'Ulei 5W30', quantity: 5, unitPrice: 83 },
      ],
      version: 1,
    });
    update.flush(RECORD);
    await waitFor(() => {
      expect(address()).toBe('/service-records/record-oil');
    });
  });

  it('keeps a colleague who has left the team on the record', async () => {
    const gone = { id: 'user-dan', fullName: 'Dan Mureșan' };
    const user = await openEdit('OWNER', { ...RECORD, mechanic: gone });
    (await nextRequest('GET', USERS)).flush(TEAM);
    await screen.findByRole('option', { name: 'Vlad Stănescu' });

    const who = screen.getByLabelText<HTMLSelectElement>('Cine a lucrat');
    expect(who.selectedOptions[0].textContent.trim()).toBe('Dan Mureșan');
    await user.click(save());

    expect(bodyOf(await nextRequest('PUT', RECORD_URL))).toMatchObject({ mechanicId: 'user-dan' });
  });

  it('keeps what was typed when someone else saved first, until the user gives it up', async () => {
    const user = await openEdit('MECHANIC');
    await user.type(input('Ce s-a lucrat'), ' și aer');
    await press(user, 'Șterge rândul 2');
    await user.click(save());
    refuse(await nextRequest('PUT', RECORD_URL), 409, 'STALE_VERSION');

    expect(textOf(await screen.findByRole('alert'))).toContain('Altcineva a salvat modificări');
    expect(input('Ce s-a lucrat').value).toBe('Schimb ulei și filtre și aer');

    await user.click(screen.getByRole('button', { name: 'Încarcă varianta salvată' }));
    (await nextRequest('GET', RECORD_URL)).flush({ ...RECORD, description: 'Altceva', version: 2 });
    await waitFor(() => {
      expect(input('Ce s-a lucrat').value).toBe('Altceva');
    });
    expect(inLine(2, 'Descriere').value).toBe('Ulei 5W30');
    await user.click(save());
    expect(bodyOf(await nextRequest('PUT', RECORD_URL))).toMatchObject({ version: 2 });
  });

  it('sends new work under the same key until it is saved, and changed work under another', async () => {
    const user = await openFromVehicle();
    await fillIn(user);
    await user.click(save());
    const lost = await nextRequest('POST', RECORDS);
    loseConnection(lost);
    await screen.findByRole('alert');

    await user.click(save());
    const again = await nextRequest('POST', RECORDS);
    expect(keyOf(again)).toBe(keyOf(lost));
    loseConnection(again);
    // What went wrong before still stands there for a moment, but nobody can type yet.
    await waitFor(() => {
      expect(input('Ce s-a lucrat').closest('fieldset')?.disabled).toBe(false);
    });

    await user.type(input('Ce s-a lucrat'), ' și filtre');
    await user.click(save());
    expect(keyOf(await nextRequest('POST', RECORDS))).not.toBe(keyOf(lost));
  });

  it('sends a correction under the same key until it is saved, and one of a newer version under another', async () => {
    const user = await openEdit('MECHANIC');
    await user.click(save());
    const lost = await nextRequest('PUT', RECORD_URL);
    loseConnection(lost);
    await screen.findByRole('alert');

    await user.click(save());
    const again = await nextRequest('PUT', RECORD_URL);
    expect(keyOf(again)).toBe(keyOf(lost));
    refuse(again, 409, 'STALE_VERSION');
    await user.click(await screen.findByRole('button', { name: 'Încarcă varianta salvată' }));
    (await nextRequest('GET', RECORD_URL)).flush({ ...RECORD, version: 2 });

    await user.click(await screen.findByRole('button', { name: 'Salvează lucrarea' }));
    expect(keyOf(await nextRequest('PUT', RECORD_URL))).not.toBe(keyOf(lost));
  });

  it('warns that new work may have been saved when the answer got lost', async () => {
    const user = await openFromVehicle();
    await fillIn(user);
    await user.click(save());

    loseConnection(await nextRequest('POST', RECORDS));

    expect(textOf(await screen.findByRole('alert'))).toContain(
      'Verifică în istoricul mașinii dacă lucrarea apare deja',
    );
    const history = screen.getByRole<HTMLAnchorElement>('link', {
      name: 'Deschide mașina într-o filă nouă',
    });
    expect(history.getAttribute('href')).toBe('/vehicles/vehicle-logan');
    expect(history.target).toBe('_blank');
    expect(input('Ce s-a lucrat').value).toBe('Schimb ulei');
  });

  it('keeps what was typed when the session is renewed in the background', async () => {
    const user = await openFromVehicle('OWNER');
    (await nextRequest('GET', USERS)).flush(TEAM);
    await press(user, 'Adaugă piesă');
    await user.type(inLine(1, 'Descriere'), 'Filtru');
    pickDay('2026-12-20');

    new BroadcastChannel('carservice.session').postMessage({
      type: 'renewed',
      session: sessionOf(currentUser('OWNER'), 'token-2'),
    });
    await user.type(input('Ce s-a lucrat'), 'Schimb ulei');

    expect(input('Data').value).toBe('2026-12-20');
    expect(inLine(1, 'Descriere').value).toBe('Filtru');
  });

  it('asks before it throws away what was typed', async () => {
    const user = await openFromVehicle();
    await press(user, 'Adaugă piesă');

    await user.click(screen.getByRole('link', { name: 'Înapoi la Fișa mașinii' }));

    const question = await screen.findByRole('alertdialog', { name: 'Pleci fără să salvezi?' });
    await user.click(within(question).getByRole('button', { name: 'Rămâi pe pagină' }));
    expect(address()).toBe(FROM_VEHICLE);
  });

  describe('when a phone stops the app in the background', () => {
    let memory: FakePageMemory;
    let outbox: FakeOutbox | null;

    beforeEach(() => {
      memory = new FakePageMemory();
      outbox = null;
      TestBed.overrideProvider(PAGE_MEMORY, { useValue: memory });
    });

    /** It opens at its first page, and has nothing but what was written down. */
    async function startAgain(as: Role = 'MECHANIC'): Promise<UserEvent> {
      memory.restart();
      TestBed.resetTestingModule();
      document.body.replaceChildren();
      TestBed.overrideProvider(PAGE_MEMORY, { useValue: memory });
      TestBed.overrideProvider(OUTBOX, { useValue: outbox });
      return openApp('/account', { as });
    }

    it('offers to go on with new work, as it was typed', async () => {
      const user = await openFromVehicle();
      await user.type(input('Kilometraj'), '142380');
      await user.type(input('Ce s-a lucrat'), 'Schimb ul');
      await press(user, 'Adaugă piesă');
      await user.type(inLine(1, 'Descriere'), 'Filtru');
      memory.leaving.next();
      expect(memory.written.job).toMatchObject({
        typed: { vehicle: { id: VEHICLE.id, licensePlate: VEHICLE.licensePlate } },
      });
      // The page has got the whole car, with its owner.
      expect(JSON.stringify(memory.written.job)).not.toContain(VEHICLE.vin);
      expect(JSON.stringify(memory.written.job)).not.toContain('customer');

      const later = await startAgain();
      expect(await screen.findByText(/Lucrarea pentru CJ 12 STF a rămas nesalvată/)).toBeTruthy();
      await later.click(screen.getByRole('link', { name: 'Continuă' }));
      (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
      await waitFor(() => {
        expect(input('Ce s-a lucrat').value).toBe('Schimb ul');
      });
      expect(input('Kilometraj').value).toBe('142.380');
      expect(inLine(1, 'Descriere').value).toBe('Filtru');
      expect(screen.queryByRole('link', { name: 'Continuă' })).toBeNull();

      // Leaving it asks as before, and after that nothing is offered any more.
      await later.click(screen.getByRole('link', { name: 'Înapoi la Fișa mașinii' }));
      const question = await screen.findByRole('alertdialog', { name: 'Pleci fără să salvezi?' });
      await later.click(within(question).getByRole('button', { name: 'Pleacă fără salvare' }));
      await waitFor(() => {
        expect(memory.written.job).toBeUndefined();
      });
    });

    it('still knows the appointment that the work was planned as', async () => {
      const user = await openApp(`${FROM_VEHICLE}?appointmentId=appointment-1`, { as: 'MECHANIC' });
      (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
      await screen.findByLabelText('Kilometraj');
      await fillIn(user);
      memory.leaving.next();

      const later = await startAgain();
      await later.click(await screen.findByRole('link', { name: 'Continuă' }));
      (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
      await waitFor(() => {
        expect(input('Ce s-a lucrat').value).toBe('Schimb ulei');
      });
      await later.click(save());
      expect(bodyOf(await nextRequest('POST', RECORDS))).toMatchObject({
        appointmentId: 'appointment-1',
        status: 'IN_PROGRESS',
      });
    });

    it('belongs to the appointment from which it is opened now, whatever was left for the same car', async () => {
      const user = await openFromVehicle();
      await fillIn(user);
      memory.leaving.next();

      memory.restart();
      TestBed.resetTestingModule();
      document.body.replaceChildren();
      TestBed.overrideProvider(PAGE_MEMORY, { useValue: memory });
      const later = await openApp(`${FROM_VEHICLE}?appointmentId=appointment-1`, {
        as: 'MECHANIC',
      });
      (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
      await waitFor(() => {
        expect(input('Ce s-a lucrat').value).toBe('Schimb ulei');
      });
      await later.click(save());
      expect(bodyOf(await nextRequest('POST', RECORDS))).toMatchObject({
        appointmentId: 'appointment-1',
      });
    });

    /** Goes on with the job, which is now like this, and saves it. Returns the request. */
    async function goOnWith(now: Partial<ServiceRecord>, isBack: () => boolean) {
      const user = await startAgain();
      await user.click(await screen.findByRole('link', { name: 'Continuă' }));
      (await nextRequest('GET', RECORD_URL)).flush({ ...RECORD, ...now, version: 2 });
      await waitFor(() => {
        expect(isBack()).toBe(true);
      });
      await user.click(save());
      return nextRequest('PUT', RECORD_URL);
    }

    it('puts only what was typed into a job that a colleague has changed since', async () => {
      const user = await openEdit('MECHANIC');
      await user.type(input('Ce s-a lucrat'), ' de aer');
      memory.leaving.next();

      const request = await goOnWith({ warrantyNote: '24 luni' }, () =>
        input('Ce s-a lucrat').value.endsWith(' de aer'),
      );
      expect(bodyOf(request)).toMatchObject({
        description: 'Schimb ulei și filtre de aer',
        warrantyNote: '24 luni',
        version: 2,
      });
    });

    /** Nobody's text goes without a word (ADR 0017): the queue compares the job with what the form says it has shown. */
    it('says that it has not shown the text that a colleague has written since', async () => {
      const user = await openEdit('MECHANIC');
      await user.type(input('Ce s-a lucrat'), ' de aer');
      memory.leaving.next();

      const { request } = await goOnWith({ description: 'Scris de colegă' }, () =>
        input('Ce s-a lucrat').value.endsWith(' de aer'),
      );
      expect(request.context.get(SHOWN)).toMatchObject({ description: RECORD.description });
    });

    it('says that it has not shown the line that a colleague has added since', async () => {
      const user = await openEdit('MECHANIC');
      await press(user, 'Adaugă piesă');
      await user.type(inLine(3, 'Descriere'), 'Garnitură');
      await user.type(inLine(3, 'Preț unitar (lei)'), '10');
      memory.leaving.next();

      const [line] = RECORD.lines;
      const theirs = { ...line, description: 'Volantă' };
      const { request } = await goOnWith(
        { lines: [...RECORD.lines, theirs] },
        () => inLine(3, 'Descriere').value === 'Garnitură',
      );
      expect(request.context.get(SHOWN)).toMatchObject({ lines: RECORD.lines });
    });

    it('takes what it has sent itself, and the queue has kept, for no news', async () => {
      outbox = new FakeOutbox();
      TestBed.overrideProvider(OUTBOX, { useValue: outbox });
      const user = await openEdit('MECHANIC');
      const sent = { description: 'Trimis' } as Work;
      outbox.seenOf.mockReturnValue([sent]);
      await user.type(input('Ce s-a lucrat'), ' de aer');
      memory.leaving.next();

      const { request } = await goOnWith({ description: 'Trimis' }, () =>
        input('Ce s-a lucrat').value.endsWith(' de aer'),
      );
      expect(request.context.get(SHOWN)).toMatchObject({ description: 'Trimis' });
    });

    /** The queue has it, and sends it after the start. Going on with it would make a second job. */
    it('writes nothing down that is already being saved', async () => {
      const user = await openFromVehicle();
      await user.type(input('Kilometraj'), '142380');
      await user.type(input('Ce s-a lucrat'), 'Schimb ulei');
      await user.click(save());
      await nextRequest('POST', RECORDS);
      memory.leaving.next();

      expect(memory.written.job).toBeUndefined();
    });

    it.each([
      ['has written it', 'before'],
      ['is still writing it', 'after'],
    ])(
      'writes it down after all if it is refused while the app is away, and the queue %s',
      async (_, when) => {
        let writeIt: () => void = () => undefined;
        outbox = Object.assign(new FakeOutbox(), {
          settled: () => new Promise<void>((resolve) => (writeIt = resolve)),
        });
        TestBed.overrideProvider(OUTBOX, { useValue: outbox });
        const user = await openFromVehicle();
        await user.type(input('Kilometraj'), '142380');
        await user.type(input('Ce s-a lucrat'), 'Schimb ulei');
        await user.click(save());
        const request = await nextRequest('POST', RECORDS);
        if (when === 'before') {
          writeIt();
          await drawn();
        }
        memory.leaving.next();
        writeIt();
        await drawn();
        refuse(request, 403, 'FORBIDDEN');

        await waitFor(() => {
          expect(memory.written.job).toMatchObject({ typed: { description: 'Schimb ulei' } });
        });
      },
    );

    it('forgets it when the person does not want it any more', async () => {
      const user = await openFromVehicle();
      await user.type(input('Ce s-a lucrat'), 'Schimb');
      memory.leaving.next();

      const later = await startAgain();
      await later.click(await screen.findByRole('button', { name: 'Renunță la ea' }));
      await waitFor(() => {
        expect(screen.queryByText(/a rămas nesalvată/)).toBeNull();
      });
      expect(memory.written.job).toBeUndefined();
    });

    describe('and the job has gone meanwhile', () => {
      const WAITING_URL = '/api/v1/service-records/waiting-1';

      async function typeAndStop(url = RECORD_URL, as?: Role): Promise<UserEvent> {
        const id = url.split('/').at(-1) ?? '';
        const user = await openApp(`/service-records/${id}/edit`, { as: 'MECHANIC' });
        const jobTemplates = [{ id: TEMPLATE.id, name: TEMPLATE.name }];
        (await nextRequest('GET', url)).flush({ ...RECORD, id, jobTemplates });
        await waitFor(() => {
          expect(input('Ce s-a lucrat').value).toBe(RECORD.description);
        });
        await user.type(input('Ce s-a lucrat'), ' de aer');
        await press(user, 'Adaugă piesă');
        await user.type(inLine(3, 'Descriere'), 'Garnitură');
        await user.type(inLine(3, 'Preț unitar (lei)'), '10');
        memory.leaving.next();
        return startAgain(as);
      }

      it('goes on as a new job if it was one that was given up before it was sent', async () => {
        outbox = new FakeOutbox();
        TestBed.overrideProvider(OUTBOX, { useValue: outbox });
        outbox.isGivenUp.mockImplementation((id) => id === 'waiting-1');
        const user = await typeAndStop(WAITING_URL);
        await user.click(await screen.findByRole('link', { name: 'Continuă' }));
        (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
        await waitFor(() => {
          expect(input('Ce s-a lucrat').value).toBe('Schimb ulei și filtre de aer');
        });
        await user.click(save());

        expect(bodyOf(await nextRequest('POST', RECORDS))).toMatchObject({
          vehicleId: VEHICLE.id,
          description: 'Schimb ulei și filtre de aer',
          mileageKm: RECORD.mileageKm,
          serviceDate: RECORD.serviceDate,
          jobTemplateIds: [TEMPLATE.id],
          lines: [{}, {}, { kind: 'PART', description: 'Garnitură', quantity: 1, unitPrice: 10 }],
        });
      });

      it('still belongs to its appointment then, and to whoever has done it', async () => {
        outbox = new FakeOutbox();
        TestBed.overrideProvider(OUTBOX, { useValue: outbox });
        outbox.isGivenUp.mockReturnValue(true);
        outbox.appointmentOf.mockImplementation((id) =>
          id === 'waiting-1' ? 'appointment-1' : undefined,
        );
        const user = await typeAndStop(WAITING_URL, 'OWNER');
        await user.click(await screen.findByRole('link', { name: 'Continuă' }));
        (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
        (await nextRequest('GET', '/api/v1/appointments/appointment-1')).flush({
          ...APPOINTMENT,
          mechanic: { id: IOANA.id, fullName: IOANA.fullName },
        });
        await screen.findByText(/^Din programarea de/);
        (await nextRequest('GET', USERS)).flush(TEAM);
        await user.click(save());

        expect(bodyOf(await nextRequest('POST', RECORDS))).toMatchObject({
          appointmentId: 'appointment-1',
          mechanicId: 'user-vlad',
        });
      });

      const TYPED = ['Ce s-a lucrat: Schimb ulei și filtre de aer', 'Garnitură, 1 × 10'];

      it.each<[string, (request: TestRequest) => void, RegExp]>([
        [
          'deleted',
          (request) => {
            refuse(request, 404, 'SERVICE_RECORD_NOT_FOUND');
          },
          /Lucrarea nu există/,
        ],
        [
          'invoiced',
          (request) => {
            request.flush({ ...RECORD, status: 'INVOICED' });
          },
          /Lucrarea este facturată/,
        ],
      ])('shows what was typed to copy it if the job was %s', async (_, answer, why) => {
        const user = await typeAndStop();
        await user.click(await screen.findByRole('link', { name: 'Continuă' }));
        answer(await nextRequest('GET', RECORD_URL));

        expect(await screen.findByText(why)).toBeTruthy();
        const text = textOf(await screen.findByText(/^Ce s-a lucrat:/));
        for (const part of TYPED) {
          expect(text).toContain(part);
        }
        await user.click(screen.getByRole('button', { name: 'Copiază textul' }));
        expect(await screen.findByText('Textul a fost copiat.')).toBeTruthy();
        expect(await navigator.clipboard.readText()).toContain('Garnitură, 1 × 10');
        expect(memory.left().job).toBeDefined();

        await user.click(screen.getByRole('button', { name: 'Renunță la ea' }));
        await waitFor(() => {
          expect(screen.queryByText(/^Ce s-a lucrat:/)).toBeNull();
        });
        expect(memory.left().job).toBeUndefined();
        // Nothing hides behind the message that would ask before the page is left.
        await user.click(screen.getByRole('link', { name: 'Înapoi la Lucrare' }));
        await waitFor(() => {
          expect(address()).toBe('/service-records/record-oil');
        });
      });
    });

    it('writes nothing down that nobody has typed', async () => {
      await openFromVehicle();
      memory.leaving.next();
      expect(memory.written.job).toBeUndefined();
    });
  });

  it('says that the car is gone when its page was open for too long', async () => {
    await openApp(FROM_VEHICLE, { as: 'MECHANIC' });
    refuse(await nextRequest('GET', VEHICLE_URL), 404, 'VEHICLE_NOT_FOUND');

    expect(textOf(await screen.findByRole('alert'))).toContain('Mașina nu există');
    expect(screen.queryByRole('button', { name: 'Salvează lucrarea' })).toBeNull();
  });

  it('is closed to someone who may only look', async () => {
    await openApp(FROM_VEHICLE, { as: 'READ_ONLY' });

    expect(await screen.findByRole('heading', { name: 'Nu ai acces aici' })).toBeTruthy();
  });

  describe('once work is invoiced', () => {
    const INVOICED = { ...RECORD, status: 'INVOICED' as const };

    function statuses(): string[] {
      return within(screen.getByRole('group', { name: 'Stare' }))
        .getAllByRole('radio')
        .map((radio) => textOf(radio.parentElement ?? radio));
    }

    it('does not offer a mechanic to say so', async () => {
      await openEdit('MECHANIC');
      expect(statuses()).toEqual(['Ciornă', 'În lucru', 'Gata']);
    });

    it('tells a mechanic why the form is closed to them', async () => {
      await openApp('/service-records/record-oil/edit', { as: 'MECHANIC' });
      (await nextRequest('GET', RECORD_URL)).flush(INVOICED);

      expect(await screen.findByText(/Lucrarea este facturată\. Doar proprietarul/)).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Salvează lucrarea' })).toBeNull();
    });

    it('lets an owner take it back', async () => {
      const user = await openEdit('OWNER', INVOICED);
      expect(statuses()).toEqual(['Ciornă', 'În lucru', 'Gata', 'Facturată']);
      await user.click(screen.getByRole('radio', { name: 'Gata' }));
      await user.click(save());

      expect(bodyOf(await nextRequest('PUT', RECORD_URL))).toMatchObject({ status: 'DONE' });
    });
  });

  describe('with the usual jobs', () => {
    async function choose(user: UserEvent, name: string): Promise<void> {
      await user.click(await screen.findByRole('button', { name: 'Adaugă o lucrare obișnuită' }));
      await user.click(await screen.findByRole('button', { name }));
      await drawn();
    }

    async function openWithRate(labourRate: number | undefined) {
      const { shop, ...user } = currentUser('MECHANIC');
      const opened = await openFromVehicle();
      new BroadcastChannel('carservice.session').postMessage({
        type: 'renewed',
        session: sessionOf({ ...user, shop: { ...shop, labourRate } }),
      });
      return opened;
    }

    it('fills in what is there, labour at the hourly rate, and says which prices are missing', async () => {
      const user = await openWithRate(180);
      await offerTemplates([TEMPLATE]);
      await choose(user, 'Schimb ulei');

      expect(input('Ce s-a lucrat').value).toBe('Schimb ulei și filtre');
      expect(input(/Garanție/).value).toBe('6 luni');
      expect([1, 2, 3].map((number) => inLine(number, /Preț/).value)).toEqual([
        '180,00',
        '',
        '45,00',
      ]);
      expect(inLine(2, 'Cantitate').value).toBe('4,3');
      expect(textOf(await screen.findByText(/Am adăugat „Schimb ulei”/))).toContain(
        'Am adăugat „Schimb ulei”, 3 rânduri. Lipsește prețul la 1 rând.',
      );
      expect(screen.getByText(/La manoperă pornim de la tariful pe oră/)).toBeTruthy();
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Adaugă o lucrare obișnuită' }),
      );
    });

    it('waits for the price of labour too where the shop has no rate', async () => {
      const user = await openWithRate(undefined);
      await offerTemplates([TEMPLATE]);
      await choose(user, 'Schimb ulei');

      expect(inLine(1, /Preț/).value).toBe('');
      expect(screen.getByText(/Lipsește prețul la 2 rânduri\./)).toBeTruthy();
    });

    it('adds one after the other to what was typed, and takes the last one out again', async () => {
      const user = await openFromVehicle();
      const brakes: JobTemplate = {
        id: 'template-pads',
        name: 'Plăcuțe față',
        lines: [{ kind: 'PART', description: 'Set plăcuțe', quantity: 1 }],
        maintenance: {},
        updatedAt: TEMPLATE.updatedAt,
        version: 1,
      };
      await offerTemplates([TEMPLATE, brakes]);
      await user.type(input('Ce s-a lucrat'), 'Zgomot la frânare');
      await user.type(input(/Garanție/), '1 an');
      await choose(user, 'Schimb ulei');
      await choose(user, 'Plăcuțe față');
      expect(input('Ce s-a lucrat').value).toBe(
        'Zgomot la frânare\nSchimb ulei și filtre\nPlăcuțe față',
      );
      expect(input(/Garanție/).value).toBe('1 an');
      expect(inLine(4, 'Descriere').value).toBe('Set plăcuțe');

      await press(user, 'Scoate ce am adăugat');

      expect(input('Ce s-a lucrat').value).toBe('Zgomot la frânare\nSchimb ulei și filtre');
      expect(screen.queryByRole('group', { name: 'Rândul 4' })).toBeNull();
      expect(inLine(3, 'Descriere').value).toBe('Filtru ulei');
    });

    it('does not cut one off that has no room', async () => {
      const lines = Array.from({ length: 49 }, () => TEMPLATE.lines[1]);
      // Two lines are there already.
      const user = await openEdit('MECHANIC');
      await offerTemplates([{ ...TEMPLATE, lines }]);
      await choose(user, 'Schimb ulei');

      expect(await screen.findByText(/Nu mai încape/)).toBeTruthy();
      expect(input('Ce s-a lucrat').value).toBe(RECORD.description);
      expect(screen.queryByRole('group', { name: 'Rândul 3' })).toBeNull();
    });

    it('says to an owner where they come from when there are none', async () => {
      await openFromVehicle('OWNER');
      await offerTemplates([]);

      const link = await screen.findByRole<HTMLAnchorElement>('link', {
        name: 'Pregătește-le într-o filă nouă',
      });
      expect(link.getAttribute('href')).toBe('/job-templates');
      expect(link.target).toBe('_blank');
    });

    it('takes no room from a mechanic when there are none', async () => {
      await openFromVehicle();
      await offerTemplates([]);

      await new Promise((drawn) => setTimeout(drawn, 50));
      expect(screen.queryByText(/se pot completa singure/)).toBeNull();
      expect(screen.queryByRole('button', { name: 'Adaugă o lucrare obișnuită' })).toBeNull();
    });

    it('can be loaded again, and is not needed to go on', async () => {
      const user = await openFromVehicle();
      loseConnection(await nextRequest('GET', TEMPLATES));

      await screen.findByText(/Nu am putut încărca lucrările obișnuite/);
      expect(save()).toBeTruthy();
      await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
      await offerTemplates([TEMPLATE]);
      expect(
        await screen.findByRole('button', { name: 'Adaugă o lucrare obișnuită' }),
      ).toBeTruthy();
    });
  });

  describe('when the mileage does not fit', () => {
    const REASON = /De ce este corect așa/;

    function work(id: string, serviceDate: string, mileageKm: number): ServiceRecordItem {
      const { lines, ...item } = RECORD;
      expect(lines).toBeTruthy();
      return { ...item, id, serviceDate, mileageKm };
    }

    interface Known {
      readonly known?: number;
      /** The two newest of the day of the work or later. */
      readonly since?: readonly ServiceRecordItem[];
      readonly day?: string;
    }

    /** Answers what the page asks about the past of the car. */
    async function answerHistory({ known, since = [], day = '2026-12-22' }: Known): Promise<void> {
      const newest = await nextRequest('GET', RECORDS);
      expect(queryOf(newest)).toEqual({
        vehicleId: 'vehicle-logan',
        from: day,
        sort: 'SERVICE_DATE',
        direction: 'DESC',
        page: '0',
        size: '2',
      });
      newest.flush(pageOf(since));
      (await nextRequest('GET', VEHICLE_URL)).flush({ ...VEHICLE, mileageKm: known });
    }

    async function typeMileage(user: UserEvent, mileage: string): Promise<void> {
      await user.clear(input('Kilometraj'));
      await user.type(input('Kilometraj'), mileage);
      await user.tab();
    }

    it('says what the last known mileage is', async () => {
      await openFromVehicle();
      await answerHistory({ known: 142380 });

      expect(await screen.findByText('Ultimul știut: 142.380 km')).toBeTruthy();
    });

    it('warns a mechanic of less than the car has, and lets the server decide', async () => {
      const text = 'Mașina are deja 142.380 km.';
      const user = await openFromVehicle();
      await answerHistory({ known: 142380, since: [work('record-3', '2026-12-22', 142380)] });
      await typeMileage(user, '142.379');

      expect(
        await screen.findByText(
          `${text} Verifică numărul și data. Doar proprietarul poate salva așa, cu un motiv.`,
        ),
      ).toBeTruthy();
      expect(mistakeIn(input('Kilometraj'))).toBeUndefined();
      expect(screen.queryByLabelText(REASON)).toBeNull();
      await user.type(input('Ce s-a lucrat'), 'Schimb ulei');
      await user.click(save());

      const create = await nextRequest('POST', RECORDS);
      expect(bodyOf(create)).not.toHaveProperty('mileageOverrideReason');
      refuse(create, 409, 'MILEAGE_CONFLICT', { fields: { mileageKm: 'OUT_OF_ORDER' } });
      await waitFor(() => {
        expect(mistakeIn(input('Kilometraj'))).toMatch(/Doar proprietarul poate salva/);
      });
      expect(screen.getByText(text)).toBeTruthy();
    });

    it.each<[string, Known, string]>([
      ['as much as the car has', { known: 142380 }, '142.380'],
      ['anything where nothing is known', {}, '5'],
      [
        'an older day, which only the server can judge',
        { known: 500, day: '2026-12-10', since: [work('record-2', '2026-12-15', 500)] },
        '2',
      ],
    ])('has nothing against %s', async (_case, known, mileage) => {
      const user = await openFromVehicle();
      if (known.day !== undefined) {
        await answerHistory({});
        pickDay(known.day);
      }
      await answerHistory(known);
      await typeMileage(user, mileage);

      await waitFor(() => {
        expect(input('Kilometraj').value).toBe(mileage);
      });
      expect(screen.queryByText(/^Mașina are deja/)).toBeNull();
    });

    it('looks again when the day changes after the mileage', async () => {
      const user = await openFromVehicle();
      await answerHistory({ known: 142380 });
      await typeMileage(user, '98.000');
      expect(await screen.findByText(/^Mașina are deja/)).toBeTruthy();

      pickDay('2026-12-10');
      await answerHistory({
        known: 142380,
        day: '2026-12-10',
        since: [work('record-2', '2026-12-15', 142380)],
      });

      await waitFor(() => {
        expect(screen.queryByText(/^Mașina are deja/)).toBeNull();
      });
    });

    it('offers an owner to say why before saving, and insists once the server has refused', async () => {
      const user = await openFromVehicle('OWNER');
      await answerHistory({ known: 142380 });
      await user.type(input('Ce s-a lucrat'), 'Schimb ulei');
      await typeMileage(user, '98.000');
      expect(await screen.findByLabelText(REASON)).toBeTruthy();
      expect(screen.getByText('Mașina are deja 142.380 km.')).toBeTruthy();
      await user.click(save());
      const create = await nextRequest('POST', RECORDS);
      expect(bodyOf(create)).not.toHaveProperty('mileageOverrideReason');
      refuse(create, 409, 'MILEAGE_CONFLICT', { fields: { mileageKm: 'OUT_OF_ORDER' } });

      const reason = await screen.findByLabelText(REASON);
      await waitFor(() => {
        expect(mistakeIn(reason)).toBe('Completează acest câmp.');
      });
      expect(mistakeIn(input('Kilometraj'))).toMatch(/scrie mai jos de ce este corect așa/);
      await user.click(save());
      TestBed.inject(HttpTestingController).expectNone({ method: 'POST', url: RECORDS });

      await user.type(reason, ' Bord  schimbat ');
      await user.click(save());

      expect(bodyOf(await nextRequest('POST', RECORDS))).toMatchObject({
        mileageKm: 98000,
        mileageOverrideReason: 'Bord schimbat',
      });
    });

    it('forgets the reason once the mileage fits', async () => {
      const user = await openFromVehicle('OWNER');
      await answerHistory({ known: 142380 });
      await user.type(input('Ce s-a lucrat'), 'Schimb ulei');
      await typeMileage(user, '98.000');
      await user.type(await screen.findByLabelText(REASON), 'Bord schimbat');
      await typeMileage(user, '142.400');
      await user.click(save());

      expect(bodyOf(await nextRequest('POST', RECORDS))).not.toHaveProperty(
        'mileageOverrideReason',
      );
    });

    it('asks an owner for the reason when only the server knew', async () => {
      const user = await openFromVehicle('OWNER');
      await fillIn(user);
      await user.click(save());
      refuse(await nextRequest('POST', RECORDS), 409, 'MILEAGE_CONFLICT', {
        fields: { mileageKm: 'OUT_OF_ORDER' },
      });

      const reason = await screen.findByLabelText(REASON);
      await user.type(reason, 'Bord schimbat');
      await user.click(save());

      expect(bodyOf(await nextRequest('POST', RECORDS))).toMatchObject({
        mileageKm: 142380,
        mileageOverrideReason: 'Bord schimbat',
      });
    });

    it('tells a mechanic when only the server knew, and never sends a reason for them', async () => {
      const user = await openFromVehicle();
      await fillIn(user);
      await user.click(save());
      refuse(await nextRequest('POST', RECORDS), 409, 'MILEAGE_CONFLICT', {
        fields: { mileageKm: 'OUT_OF_ORDER' },
      });

      await waitFor(() => {
        expect(mistakeIn(input('Kilometraj'))).toMatch(/Doar proprietarul poate salva/);
      });
      expect(screen.queryByLabelText(REASON)).toBeNull();
    });

    it('does not ask again about work that is saved like that', async () => {
      const user = await openEdit('MECHANIC');
      await answerHistory({ known: 200000, day: '2026-12-18' });
      await user.type(input('Ce s-a lucrat'), ' și aer');
      await user.click(save());

      expect(bodyOf(await nextRequest('PUT', RECORD_URL))).toMatchObject({ mileageKm: 142380 });
    });

    it('does not compare work with itself, but warns a mechanic who lowers it', async () => {
      const user = await openEdit('MECHANIC');
      await answerHistory({
        known: 142380,
        day: '2026-12-18',
        since: [work('record-oil', '2026-12-18', 142380)],
      });
      await typeMileage(user, '142.000');

      expect(await screen.findByText(/^Mașina are deja 142\.380 km\./)).toBeTruthy();
      await typeMileage(user, '142.500');
      await waitFor(() => {
        expect(screen.queryByText(/^Mașina are deja/)).toBeNull();
      });
    });
  });

  describe('opened from the list', () => {
    const GOLF = {
      ...VEHICLE,
      id: 'vehicle-golf',
      licensePlate: 'B123KLM',
      brand: 'Volkswagen',
      model: 'Golf',
    };

    function chosenCar(): HTMLElement {
      return screen.getByLabelText('Mașina', { selector: 'output' });
    }

    async function openFromList() {
      const user = await openApp('/service-records/new', { as: 'MECHANIC' });
      const box = await screen.findByRole<HTMLInputElement>('combobox', { name: 'Mașina' });
      return { user, box };
    }

    it('offers the newest cars and finds others by typing', async () => {
      const { user, box } = await openFromList();
      await user.click(box);
      const newest = await nextRequest('GET', VEHICLES);
      expect(queryOf(newest)).toMatchObject({ sort: 'CREATED_AT', direction: 'DESC', size: '8' });
      newest.flush(pageOf([VEHICLE, GOLF]));
      expect(await screen.findAllByRole('option')).toHaveLength(2);
      expect(box.getAttribute('aria-expanded')).toBe('true');

      await user.type(box, 'golf');
      const search = await nextRequest('GET', VEHICLES);
      expect(queryOf(search)).toMatchObject({ q: 'golf' });
      search.flush(pageOf([GOLF]));
      await user.click(await screen.findByRole('option', { name: /B 123 KLM/ }));

      await waitFor(() => {
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Schimbă' }));
      });
      expect(chosenCar().textContent).toContain('Volkswagen Golf');
      expect(screen.queryByRole('combobox', { name: 'Mașina' })).toBeNull();
    });

    it('works with the keyboard alone', async () => {
      const { user, box } = await openFromList();
      box.focus();
      await user.keyboard('{ArrowDown}');
      (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE, GOLF]));
      const options = await screen.findAllByRole('option');

      await user.keyboard('{ArrowDown}{ArrowDown}');
      await waitFor(() => {
        expect(box.getAttribute('aria-activedescendant')).toBe(options[1].id);
      });
      expect(options[1].getAttribute('aria-selected')).toBe('true');
      await user.keyboard('{ArrowDown}');
      await waitFor(() => {
        expect(box.getAttribute('aria-activedescendant')).toBe(options[0].id);
      });
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(box.getAttribute('aria-expanded')).toBe('false');
      });

      await user.type(box, 'golf');
      (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE, GOLF]));
      await waitFor(() => {
        expect(box.getAttribute('aria-expanded')).toBe('true');
      });
      await user.keyboard('{ArrowUp}{Enter}');
      await waitFor(() => {
        expect(chosenCar().textContent).toContain('Volkswagen Golf');
      });

      await user.click(screen.getByRole('button', { name: 'Schimbă' }));
      await waitFor(() => {
        expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Mașina' }));
      });
    });

    it('takes the only result on Enter, but not one that answers an older search', async () => {
      const { user, box } = await openFromList();
      await user.click(box);
      (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE]));
      await screen.findByRole('option');

      await user.type(box, 'golf{Enter}');
      expect(screen.getByRole('combobox', { name: 'Mașina' })).toBeTruthy();
      expect(screen.queryByText('Alege mașina din listă.')).toBeNull();
      (await nextRequest('GET', VEHICLES)).flush(pageOf([GOLF]));
      await screen.findByRole('option', { name: /B 123 KLM/ });
      await user.keyboard('{Enter}');

      await waitFor(() => {
        expect(chosenCar().textContent).toContain('Volkswagen Golf');
      });
    });

    it('says that a car which was only typed has to be chosen', async () => {
      const { user, box } = await openFromList();
      await user.type(box, 'CJ 12 STF');
      (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE, GOLF]));
      await user.click(input('Kilometraj'));
      await user.click(save());

      const field = box.closest('app-field');
      await waitFor(() => {
        expect(field?.querySelector('.error')?.textContent).toBe('Alege mașina din listă.');
      });
      expect(box.value).toBe('CJ 12 STF');
    });

    it('says when nothing matches and when the search fails', async () => {
      const { user, box } = await openFromList();
      await user.type(box, 'tesla');
      (await nextRequest('GET', VEHICLES)).flush(NO_VEHICLES);
      expect(await screen.findAllByText(/Nicio mașină nu se potrivește/)).not.toHaveLength(0);

      await user.type(box, 'x');
      loseConnection(await nextRequest('GET', VEHICLES));

      expect(await screen.findAllByText(/Verifică internetul/)).not.toHaveLength(0);
    });

    it('needs a car and shows the work once everything is saved', async () => {
      const { user, box } = await openFromList();
      await user.type(input('Kilometraj'), '142380');
      await user.type(input('Ce s-a lucrat'), 'Schimb ulei');
      await user.click(save());
      await waitFor(() => {
        expect(document.activeElement).toBe(box);
      });
      expect(screen.getByText('Alege mașina din listă.')).toBeTruthy();

      await user.type(box, 'logan');
      (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE]));
      await user.click(await screen.findByRole('option', { name: /CJ 12 STF/ }));
      await user.click(save());

      const create = await nextRequest('POST', RECORDS);
      expect(bodyOf(create)).toMatchObject({ vehicleId: 'vehicle-logan' });
      create.flush(RECORD);
      (await nextRequest('GET', RECORD_URL)).flush(RECORD);
      expect(address()).toBe('/service-records/record-oil');
    });
  });
});
