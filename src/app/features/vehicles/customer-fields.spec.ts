import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, loseConnection, nextRequest, queryOf, refuse } from '../../../testing/api';
import { address, mistakeIn, openApp, textOf } from '../../../testing/open-app';
import { CUSTOMER, pageOf, VEHICLE } from '../../../testing/records';
import { Customer } from '../../core/api/models';

const VEHICLES = '/api/v1/vehicles';
const CUSTOMERS = '/api/v1/customers';
const ION: Customer = {
  ...CUSTOMER,
  id: 'customer-ion',
  name: 'Ion Popescu',
  phone: '0722 000 111',
  vehicleCount: 0,
};
const NOBODY = pageOf<Customer>([]);

describe('the customer of a new car', () => {
  let user: UserEvent;

  function input(label: string | RegExp): HTMLInputElement {
    return screen.getByLabelText<HTMLInputElement>(label);
  }

  function picker(): HTMLElement {
    return screen.getByRole('combobox', { name: /^Client/ });
  }

  async function save(): Promise<void> {
    await user.click(screen.getByRole('button', { name: 'Salvează mașina' }));
  }

  /** Opens the form with the car filled in, so that only the customer is missing. */
  async function openForm(): Promise<void> {
    user = await openApp('/vehicles/new', { as: 'MECHANIC' });
    await user.type(await screen.findByLabelText('Număr de înmatriculare'), 'cj 12 stf');
    await user.type(input('Marcă'), 'Dacia');
    await user.type(input('Model'), 'Logan');
  }

  /** Types into the picker and answers the search. The first one has nothing typed yet. */
  async function look(text: string, found = NOBODY): Promise<TestRequest> {
    await user.type(picker(), text);
    let search = await nextRequest('GET', CUSTOMERS);
    while (queryOf(search)['q'] !== text) {
      search = await nextRequest('GET', CUSTOMERS);
    }
    search.flush(found);
    return search;
  }

  async function addNew(name: string): Promise<void> {
    await look(name);
    await user.click(await screen.findByRole('option', { name: `Adaugă „${name}”` }));
    await screen.findByLabelText('Numele persoanei sau al firmei');
  }

  it('is chosen from the list with the keyboard', async () => {
    await openForm();
    const search = await look('turcanu', pageOf([CUSTOMER, ION]));
    expect(queryOf(search)).toEqual({
      q: 'turcanu',
      sort: 'CREATED_AT',
      direction: 'DESC',
      page: '0',
      size: '8',
    });
    await screen.findByRole('option', { name: /Ștefan Țurcanu\s+0744 118 203/ });
    await user.keyboard('{ArrowDown}');
    await waitFor(() => {
      const id = picker().getAttribute('aria-activedescendant') ?? '';
      expect(document.getElementById(id)?.getAttribute('aria-selected')).toBe('true');
    });
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Schimbă' }));
    });
    await save();
    expect(bodyOf(await nextRequest('POST', VEHICLES))).toMatchObject({
      customerId: 'customer-stefan',
    });
  });

  it('is added on the way, without typing the name twice', async () => {
    await openForm();
    await addNew('Ion Popescu');

    await waitFor(() => {
      expect(document.activeElement).toBe(input(/^Telefon/));
    });
    expect(input('Numele persoanei sau al firmei').value).toBe('Ion Popescu');
    await user.type(input(/^Telefon/), '0722 000 111');
    await save();

    const create = await nextRequest('POST', CUSTOMERS);
    expect(bodyOf(create)).toEqual({
      name: 'Ion Popescu',
      phone: '0722 000 111',
      smsConsent: false,
      emailConsent: false,
      marketingConsent: false,
    });
    create.flush(ION);
    const car = await nextRequest('POST', VEHICLES);
    expect(bodyOf(car)).toMatchObject({ licensePlate: 'cj 12 stf', customerId: 'customer-ion' });
    car.flush(VEHICLE);
    await waitFor(() => {
      expect(address()).toBe('/vehicles/vehicle-logan');
    });
  });

  it('can be looked up by phone and then be someone new', async () => {
    await openForm();
    await addNew('0722 000 111');

    await waitFor(() => {
      expect(document.activeElement).toBe(input('Numele persoanei sau al firmei'));
    });
    expect(input(/^Telefon/).value).toBe('0722 000 111');
  });

  it('is offered as new with Enter when nobody matches', async () => {
    await openForm();
    await look('Ion Popescu');
    await screen.findByText('Niciun client nu se potrivește.', { selector: '[role=status]' });
    await user.keyboard('{Enter}');

    expect(await screen.findByLabelText('Numele persoanei sau al firmei')).toBeTruthy();
  });

  it('is not added again when only the car was refused', async () => {
    await openForm();
    await addNew('Ion Popescu');
    await user.type(input(/^Telefon/), '0722 000 111');
    await save();
    (await nextRequest('POST', CUSTOMERS)).flush(ION);
    refuse(await nextRequest('POST', VEHICLES), 409, 'LICENSE_PLATE_TAKEN', {
      fields: { licensePlate: 'TAKEN' },
    });

    await waitFor(() => {
      expect(mistakeIn(input('Număr de înmatriculare'))).toBe('Ai deja o mașină cu acest număr.');
    });
    expect(screen.getByRole('button', { name: 'Schimbă' })).toBeTruthy();
    await user.type(input('Număr de înmatriculare'), 'x');
    await save();

    expect(bodyOf(await nextRequest('POST', VEHICLES))).toMatchObject({
      customerId: 'customer-ion',
    });
  });

  it('shows what is wrong with someone new next to their fields', async () => {
    await openForm();
    await addNew('Ion Popescu');
    await user.type(input(/^Telefon/), '0722 000 111');
    await save();
    refuse(await nextRequest('POST', CUSTOMERS), 400, 'VALIDATION_FAILED', {
      fields: { phone: 'INVALID_FORMAT' },
    });

    await waitFor(() => {
      expect(mistakeIn(input(/^Telefon/))).toBe('Scrie numărul cu cifre, de exemplu 0744 123 456.');
    });
    expect(document.activeElement).toBe(input(/^Telefon/));
    expect(input('Model').value).toBe('Logan');
    TestBed.inject(HttpTestingController).expectNone(VEHICLES);
  });

  it('is looked for before a second attempt, if the first answer got lost', async () => {
    await openForm();
    await addNew('Ion Popescu');
    await user.type(input(/^Telefon/), '0722 000 111');
    await save();
    loseConnection(await nextRequest('POST', CUSTOMERS));
    expect(textOf(await screen.findByRole('alert'))).toContain('Salvează din nou');

    await save();
    const search = await nextRequest('GET', CUSTOMERS);
    expect(queryOf(search)).toMatchObject({ q: 'Ion Popescu' });
    search.flush(pageOf([{ ...ION, id: 'customer-older', vehicleCount: 1 }, ION]));

    expect(bodyOf(await nextRequest('POST', VEHICLES))).toMatchObject({
      customerId: 'customer-ion',
    });
  });

  it('is never left out without a word', async () => {
    await openForm();
    await look('Ion');
    await save();

    await waitFor(() => {
      expect(mistakeIn(picker())).toBe('Alege clientul din listă sau adaugă-l ca nou.');
    });
    TestBed.inject(HttpTestingController).expectNone(VEHICLES);

    await user.clear(picker());
    await save();
    expect(bodyOf(await nextRequest('POST', VEHICLES))).not.toHaveProperty('customerId');
  });

  it('keeps what was typed about someone new while the list is searched once more', async () => {
    await openForm();
    await addNew('Ion Popescu');
    await user.type(input(/^Telefon/), '0722 000 111');
    await user.click(screen.getByRole('button', { name: 'Caută în lista de clienți' }));

    await waitFor(() => {
      expect(document.activeElement).toBe(picker());
    });
    await user.click(picker());
    await user.click(await screen.findByRole('option', { name: 'Client nou' }));

    const name = await screen.findByLabelText<HTMLInputElement>('Numele persoanei sau al firmei');
    expect(name.value).toBe('Ion Popescu');
    expect(input(/^Telefon/).value).toBe('0722 000 111');
  });

  it('is asked about before someone leaves', async () => {
    user = await openApp('/vehicles/new', { as: 'MECHANIC' });
    await screen.findByLabelText('Număr de înmatriculare');
    await user.type(picker(), 'Ion');

    await user.click(screen.getByRole('button', { name: 'Renunță' }));

    const question = await screen.findByRole('alertdialog', { name: 'Pleci fără să salvezi?' });
    expect(within(question).getByText(/se pierde/)).toBeTruthy();
  });
});
