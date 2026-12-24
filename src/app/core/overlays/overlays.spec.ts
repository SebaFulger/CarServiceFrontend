import { Location } from '@angular/common';
import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { nextRequest } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp } from '../../../testing/open-app';
import { NO_RECORDS, pageOf, RECORD, VEHICLE } from '../../../testing/records';

const RECORDS = '/api/v1/service-records';
const RECORD_URL = `${RECORDS}/record-oil`;
const VEHICLES = '/api/v1/vehicles';
const VEHICLE_URL = `${VEHICLES}/vehicle-logan`;

describe('Overlays', () => {
  function dialogs(): NodeListOf<Element> {
    return document.querySelectorAll('ion-alert');
  }

  /** Opens a work order from the list, so that there is a page to go back to. */
  async function openRecord() {
    const user = await openApp('/service-records', { as: 'OWNER' });
    (await nextRequest('GET', RECORDS)).flush(pageOf([RECORD]));
    await user.click(await screen.findByRole('link', { name: 'Schimb ulei și filtre' }));
    (await nextRequest('GET', RECORD_URL)).flush(RECORD);
    return { user, remove: await screen.findByRole('button', { name: 'Șterge lucrarea' }) };
  }

  async function goBackToList(): Promise<void> {
    TestBed.inject(Location).back();
    (await nextRequest('GET', RECORDS)).flush(NO_RECORDS);
    await screen.findByText('Nicio lucrare încă');
  }

  it('asks once, however quickly the button is pressed again', async () => {
    const { user, remove } = await openRecord();

    await user.dblClick(remove);

    await screen.findByRole('alertdialog');
    expect(dialogs()).toHaveLength(1);
  });

  it('does not ask again while the question is open, so one "no" is enough', async () => {
    const { user, remove } = await openRecord();
    await user.click(remove);
    const question = await screen.findByRole('alertdialog');

    await user.click(remove);
    await user.click(within(question).getByRole('button', { name: 'Renunță' }));

    await waitFor(() => {
      expect(dialogs()).toHaveLength(0);
    });
    TestBed.inject(HttpTestingController).expectNone(RECORD_URL);
  });

  it('opens one menu on a double tap', async () => {
    usePhone();
    const user = await openApp('/service-records/record-oil', { as: 'OWNER' });
    (await nextRequest('GET', RECORD_URL)).flush(RECORD);

    await user.dblClick(await screen.findByRole('button', { name: 'Mai multe acțiuni' }));

    await screen.findByRole('button', { name: 'Șterge lucrarea' });
    expect(document.querySelectorAll('ion-action-sheet')).toHaveLength(1);
  });

  it('takes going back as a "no", and the question goes with its page', async () => {
    const { user, remove } = await openRecord();
    await user.click(remove);
    await screen.findByRole('alertdialog');

    await goBackToList();

    await waitFor(() => {
      expect(dialogs()).toHaveLength(0);
    });
    TestBed.inject(HttpTestingController).expectNone(RECORD_URL);
  });

  it('does not open a question whose page has already gone', async () => {
    const { user, remove } = await openRecord();
    await user.click(remove);
    expect(screen.queryByRole('alertdialog')).toBeNull();

    await goBackToList();

    expect(dialogs()).toHaveLength(0);
  });

  it('asks about unsaved changes once when "back" is pressed twice', async () => {
    const user = await openApp('/vehicles', { as: 'MECHANIC' });
    (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE]));
    await user.click(await screen.findByText('Dacia Logan MCV'));
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    await user.click(await screen.findByRole('link', { name: 'Modifică mașina' }));
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    await user.type(await screen.findByLabelText('Model'), ' II');

    TestBed.inject(Location).back();
    const first = await screen.findByRole('alertdialog');
    TestBed.inject(Location).back();

    await waitFor(() => {
      expect(first.isConnected).toBe(false);
    });
    await screen.findByRole('alertdialog');
    expect(dialogs()).toHaveLength(1);
    await user.click(await screen.findByRole('button', { name: 'Rămâi pe pagină' }));
    await waitFor(() => {
      expect(dialogs()).toHaveLength(0);
    });
    expect(address()).toBe('/vehicles/vehicle-logan/edit');
  });
});
