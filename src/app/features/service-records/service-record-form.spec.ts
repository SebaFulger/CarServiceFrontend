import { fireEvent, screen, waitFor, within } from '@testing-library/dom';
import {
  bodyOf,
  currentUser,
  loseConnection,
  nextRequest,
  queryOf,
  refuse,
  sessionOf,
} from '../../../testing/api';
import { address, openApp, textOf } from '../../../testing/open-app';
import { NO_RECORDS, NO_VEHICLES, pageOf, RECORD, TEAM, VEHICLE } from '../../../testing/records';
import { Role } from '../../core/api/models';

const RECORDS = '/api/v1/service-records';
const RECORD_URL = `${RECORDS}/record-oil`;
const VEHICLES = '/api/v1/vehicles';
const VEHICLE_URL = `${VEHICLES}/vehicle-logan`;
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
    await user.type(input('Total (lei)'), '1980,5');
    await user.tab();
    expect(input('Kilometraj').value).toBe('142.380');
    expect(input('Total (lei)').value).toBe('1.980,50');
    await user.click(save());

    const create = await nextRequest('POST', RECORDS);
    expect(bodyOf(create)).toEqual({
      vehicleId: 'vehicle-logan',
      mechanicId: 'user-ioana',
      serviceDate: '2026-12-22',
      mileageKm: 142380,
      description: 'Schimb ulei și filtre\nBucșe verificate',
      total: 1980.5,
    });
    create.flush(RECORD);

    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    expect(address()).toBe('/vehicles/vehicle-logan');
    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toBe(
        'Lucrarea pentru CJ 12 STF a fost salvată.',
      );
    });
  });

  it('lets an owner say who did the work, themselves at first', async () => {
    const user = await openFromVehicle('OWNER');
    const who = await screen.findByLabelText<HTMLSelectElement>('Cine a lucrat');
    expect(who.selectedOptions[0].textContent.trim()).toBe('Ioana Șerban');
    (await nextRequest('GET', USERS)).flush(TEAM);
    await screen.findByRole('option', { name: 'Mihai Rusu (dezactivat)' });
    expect(who.selectedOptions[0].textContent.trim()).toBe('Ioana Șerban');

    await user.selectOptions(who, 'user-vlad');
    await user.type(input('Kilometraj'), '142380');
    await user.type(input('Ce s-a lucrat'), 'Schimb ulei');
    await user.type(input('Total (lei)'), '640');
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

  it('reads amounts the English way in English', async () => {
    const user = await openApp(FROM_VEHICLE, { as: 'MECHANIC', language: 'en' });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    await user.type(await screen.findByLabelText('Mileage (km)'), '142,380');
    await user.type(input('Work done'), 'Oil change');
    await user.type(input('Total (RON)'), '1,980.5');
    await user.tab();
    expect(input('Total (RON)').value).toBe('1,980.50');
    await user.click(screen.getByRole('button', { name: 'Save work order' }));

    expect(bodyOf(await nextRequest('POST', RECORDS))).toMatchObject({
      mileageKm: 142380,
      total: 1980.5,
    });
  });

  it('points at everything that is missing and starts with the first', async () => {
    const user = await openFromVehicle();

    await user.click(save());

    expect(await screen.findAllByText('Completează acest câmp.')).toHaveLength(3);
    await waitFor(() => {
      expect(document.activeElement).toBe(input('Kilometraj'));
    });
  });

  it.each([
    ['Kilometraj', '142380 km', 'Scrie doar cifre.'],
    ['Kilometraj', '10000000', 'Scrie cel mult 9.999.999.'],
    ['Total (lei)', '875,505', 'Scrie cel mult două zecimale.'],
    ['Total (lei)', 'vreo 800', 'Scrie doar suma, de exemplu 875,50.'],
    ['Total (lei)', '99999999999', 'Suma este prea mare.'],
  ])('explains a mistake in %s: %s', async (label, typed, text) => {
    const user = await openFromVehicle();
    await user.type(input(label), typed);
    await user.tab();

    expect(await screen.findByText(text)).toBeTruthy();
    expect(input(label).value).toBe(typed);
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

  it('takes no corrections while the work is being saved, and any after that fails', async () => {
    const user = await openEdit('MECHANIC');
    await user.clear(input('Total (lei)'));
    await user.type(input('Total (lei)'), '450');
    await user.click(save());
    const update = await nextRequest('PUT', RECORD_URL);
    expect(bodyOf(update)).toMatchObject({ total: 450 });

    await user.type(input('Total (lei)'), '9');
    await user.type(input('Ce s-a lucrat'), ' și aer');
    expect(input('Total (lei)').value).toBe('450,00');
    expect(input('Ce s-a lucrat').value).toBe('Schimb ulei și filtre');

    loseConnection(update);
    await screen.findByRole('alert');
    await user.type(input('Ce s-a lucrat'), ' și aer');
    await user.click(save());
    expect(bodyOf(await nextRequest('PUT', RECORD_URL))).toMatchObject({
      total: 450,
      description: 'Schimb ulei și filtre și aer',
    });
  });

  it('corrects a colleague’s work without taking it over', async () => {
    const user = await openEdit('MECHANIC');
    expect(input('Kilometraj').value).toBe('142.380');
    expect(input('Total (lei)').value).toBe('640,00');

    await user.clear(input('Total (lei)'));
    await user.type(input('Total (lei)'), '655');
    await user.click(save());

    const update = await nextRequest('PUT', RECORD_URL);
    expect(bodyOf(update)).toEqual({
      mechanicId: 'user-vlad',
      serviceDate: '2026-12-18',
      mileageKm: 142380,
      description: 'Schimb ulei și filtre',
      total: 655,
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
    await user.click(save());
    refuse(await nextRequest('PUT', RECORD_URL), 409, 'STALE_VERSION');

    expect(textOf(await screen.findByRole('alert'))).toContain('Altcineva a salvat modificări');
    expect(input('Ce s-a lucrat').value).toBe('Schimb ulei și filtre și aer');

    await user.click(screen.getByRole('button', { name: 'Încarcă varianta salvată' }));
    (await nextRequest('GET', RECORD_URL)).flush({ ...RECORD, description: 'Altceva', version: 2 });
    await waitFor(() => {
      expect(input('Ce s-a lucrat').value).toBe('Altceva');
    });
    await user.click(save());
    expect(bodyOf(await nextRequest('PUT', RECORD_URL))).toMatchObject({ version: 2 });
  });

  it('warns that new work may have been saved when the answer got lost', async () => {
    const user = await openFromVehicle();
    await user.type(input('Kilometraj'), '142380');
    await user.type(input('Ce s-a lucrat'), 'Schimb ulei');
    await user.type(input('Total (lei)'), '640');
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
    await user.type(input('Kilometraj'), '142380');
    pickDay('2026-12-20');

    new BroadcastChannel('carservice.session').postMessage({
      type: 'renewed',
      session: sessionOf(currentUser('OWNER'), 'token-2'),
    });
    await user.type(input('Ce s-a lucrat'), 'Schimb ulei');

    expect(input('Data').value).toBe('2026-12-20');
    expect(input('Kilometraj').value).toBe('142.380');
  });

  it('asks before it throws away what was typed', async () => {
    const user = await openFromVehicle();
    await user.type(input('Kilometraj'), '142380');

    await user.click(screen.getByRole('link', { name: 'Înapoi la Fișa mașinii' }));

    const question = await screen.findByRole('alertdialog', { name: 'Pleci fără să salvezi?' });
    await user.click(within(question).getByRole('button', { name: 'Rămâi pe pagină' }));
    expect(address()).toBe(FROM_VEHICLE);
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

    it('needs a car and returns to the list once everything is saved', async () => {
      const { user, box } = await openFromList();
      await user.type(input('Kilometraj'), '142380');
      await user.type(input('Ce s-a lucrat'), 'Schimb ulei');
      await user.type(input('Total (lei)'), '640');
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
      (await nextRequest('GET', RECORDS)).flush(NO_RECORDS);
      expect(address()).toBe('/service-records');
    });
  });
});
