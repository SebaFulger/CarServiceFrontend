import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, loseConnection, nextRequest, queryOf, refuse } from '../../../testing/api';
import { address, mistakeIn, openApp, textOf } from '../../../testing/open-app';
import { CUSTOMER, pageOf, VEHICLE } from '../../../testing/records';
import { Customer, Vehicle } from '../../core/api/models';

const VEHICLE_URL = '/api/v1/vehicles/vehicle-logan';
const CUSTOMERS = '/api/v1/customers';
/** Its label depends on what has happened to the car. */
const OWNER = { name: /ropriet/ };
const ION: Customer = {
  ...CUSTOMER,
  id: 'customer-ion',
  name: 'Ion Popescu',
  phone: '0722 000 111',
  vehicleCount: 0,
};

describe('OwnerForm', () => {
  let user: UserEvent;

  async function open(vehicle: Vehicle = VEHICLE): Promise<void> {
    user = await openApp('/vehicles/vehicle-logan/owner', { as: 'MECHANIC' });
    (await nextRequest('GET', VEHICLE_URL)).flush(vehicle);
    await screen.findByRole('combobox', OWNER);
  }

  async function choose(name: RegExp): Promise<void> {
    await user.click(screen.getByRole('combobox', OWNER));
    (await nextRequest('GET', CUSTOMERS)).flush(pageOf([ION, CUSTOMER]));
    await user.click(await screen.findByRole('option', { name }));
  }

  async function save(): Promise<void> {
    await user.click(screen.getByRole('button', { name: 'Schimbă proprietarul' }));
  }

  function meaning(name: RegExp): HTMLElement {
    return screen.getByRole('radio', { name });
  }

  it('says what each choice does to the work done so far', async () => {
    await open();

    expect(textOf(meaning(/vândută/).closest('label') ?? document.body)).toContain(
      'Lucrările de până acum rămân la cine avea mașina atunci.',
    );
    expect(textOf(meaning(/trecut greșit/).closest('label') ?? document.body)).toContain(
      'Mașina nu a fost niciodată la Ștefan Țurcanu. Lucrările trecute acolo din greșeală se mută la proprietarul corect.',
    );
  });

  it.each([
    [/vândută/, 'TRANSFER', 'Noul proprietar'],
    [/trecut greșit/, 'CORRECTION', 'Proprietarul corect'],
  ])('sends what %s means, with the new owner', async (name, mode, label) => {
    await open();
    await user.click(meaning(name));
    await screen.findByRole('combobox', { name: label });
    await choose(/Ion Popescu/);
    await save();

    const change = await nextRequest('PUT', `${VEHICLE_URL}/customer`);
    expect(bodyOf(change)).toEqual({ customerId: 'customer-ion', mode, version: 3 });
    change.flush({ ...VEHICLE, customer: { id: 'customer-ion', name: 'Ion Popescu' } });
    await waitFor(() => {
      expect(address()).toBe('/vehicles/vehicle-logan');
    });
    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toBe(
        'Mașina CJ 12 STF este acum la Ion Popescu.',
      );
    });
  });

  it('chooses neither for anyone, and asks before anything is sent', async () => {
    await open();
    await choose(/Ion Popescu/);
    await save();

    const group = screen.getByRole('radiogroup', { name: 'Ce s-a întâmplat' });
    await waitFor(() => {
      expect(mistakeIn(group)).toMatch(/^Alege una dintre variante\./);
      expect(document.activeElement).toBe(group);
    });
    TestBed.inject(HttpTestingController).expectNone(`${VEHICLE_URL}/customer`);
  });

  it('does not take the owner it already has', async () => {
    await open();
    await user.click(meaning(/vândută/));
    await choose(/Ștefan Țurcanu/);

    expect(await screen.findByText('Mașina este deja la acest client.')).toBeTruthy();
    await save();
    TestBed.inject(HttpTestingController).expectNone(`${VEHICLE_URL}/customer`);
  });

  it('adds a new owner on the way', async () => {
    await open();
    await user.click(meaning(/vândută/));
    await user.click(screen.getByRole('combobox', OWNER));
    (await nextRequest('GET', CUSTOMERS)).flush(pageOf([CUSTOMER]));
    await user.click(await screen.findByRole('option', { name: 'Client nou' }));
    await user.type(
      await screen.findByLabelText('Numele persoanei sau al firmei'),
      'Ion Popescu{Enter}',
    );

    (await nextRequest('POST', CUSTOMERS)).flush(ION);
    expect(bodyOf(await nextRequest('PUT', `${VEHICLE_URL}/customer`))).toMatchObject({
      customerId: 'customer-ion',
    });
  });

  it('lets a car go without knowing to whom', async () => {
    await open();
    await user.click(meaning(/vândută/));
    await user.click(screen.getByRole('checkbox', { name: /Nu știm cine este/ }));
    await waitFor(() => {
      expect(screen.queryByRole('combobox', OWNER)).toBeNull();
    });
    await save();

    const change = await nextRequest('PUT', `${VEHICLE_URL}/customer`);
    expect(bodyOf(change)).toEqual({ mode: 'TRANSFER', version: 3 });
    change.flush({ ...VEHICLE, customer: undefined });
    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toBe(
        'Mașina CJ 12 STF nu mai are client.',
      );
    });
  });

  it('asks nothing about the past of a car without an owner', async () => {
    await open({ ...VEHICLE, customer: undefined });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Adaugă proprietarul');
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();

    await choose(/Ion Popescu/);
    await user.click(screen.getByRole('button', { name: 'Salvează proprietarul' }));

    expect(bodyOf(await nextRequest('PUT', `${VEHICLE_URL}/customer`))).toMatchObject({
      customerId: 'customer-ion',
    });
  });

  it('keeps the choice when someone else saved first, until the user gives it up', async () => {
    await open();
    await user.click(meaning(/vândută/));
    await choose(/Ion Popescu/);
    await save();
    refuse(await nextRequest('PUT', `${VEHICLE_URL}/customer`), 409, 'STALE_VERSION');

    expect(textOf(await screen.findByRole('alert'))).toContain('Altcineva a salvat modificări');
    expect(screen.getByRole('button', { name: 'Schimbă' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Încarcă varianta salvată' }));
    (await nextRequest('GET', VEHICLE_URL)).flush({ ...VEHICLE, version: 4 });

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Schimbă' })).toBeNull();
    });
  });

  it.each([
    [
      'a correction',
      VEHICLE,
      'O lucrare facturată are acest client. Doar proprietarul service-ului îl poate schimba.',
    ],
    [
      'a first owner',
      { ...VEHICLE, customer: undefined },
      'O lucrare facturată nu are client. Doar proprietarul service-ului i-l poate trece.',
    ],
  ])('says why %s that would change a bill is refused', async (_case, vehicle, text) => {
    await open(vehicle);
    if (vehicle.customer !== undefined) {
      await user.click(meaning(/trecut greșit/));
    }
    await choose(/Ion Popescu/);
    await user.click(screen.getByRole('button', { name: /^(Schimbă|Salvează) proprietarul$/ }));
    refuse(await nextRequest('PUT', `${VEHICLE_URL}/customer`), 403, 'FORBIDDEN');

    expect(textOf(await screen.findByRole('alert'))).toBe(text);
  });

  it('keeps the general text for a sale, which changes no past work', async () => {
    await open();
    await user.click(meaning(/vândută/));
    await choose(/Ion Popescu/);
    await save();
    refuse(await nextRequest('PUT', `${VEHICLE_URL}/customer`), 403, 'FORBIDDEN');

    expect(textOf(await screen.findByRole('alert'))).toMatch(/^Rolul tău nu îți permite asta/);
  });

  it('sends people to the car before they try again without an answer', async () => {
    await open();
    await user.click(meaning(/vândută/));
    await choose(/Ion Popescu/);
    await save();
    loseConnection(await nextRequest('PUT', `${VEHICLE_URL}/customer`));

    expect(textOf(await screen.findByRole('alert'))).toContain('Vezi în fișa mașinii');
    expect(screen.getByRole('link', { name: /Deschide mașina/ }).getAttribute('target')).toBe(
      '_blank',
    );
  });

  it('opens from the car, for those who may change it', async () => {
    user = await openApp('/vehicles/vehicle-logan', { as: 'MECHANIC' });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    await user.click(await screen.findByRole('link', { name: 'Mașina are alt proprietar' }));

    await waitFor(() => {
      expect(address()).toBe('/vehicles/vehicle-logan/owner');
    });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    expect(await screen.findByText('Acum este la Ștefan Țurcanu.')).toBeTruthy();
    await user.click(screen.getByRole('combobox', OWNER));
    expect(queryOf(await nextRequest('GET', CUSTOMERS))).toMatchObject({ size: '8' });
  });
});
