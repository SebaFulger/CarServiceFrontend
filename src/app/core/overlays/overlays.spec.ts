import { Location } from '@angular/common';
import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActionSheetController, AlertController } from '@ionic/angular';
import { screen, waitFor, within } from '@testing-library/dom';
import { nextRequest } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp } from '../../../testing/open-app';
import { NO_RECORDS, pageOf, RECORD, VEHICLE } from '../../../testing/records';
import { Overlays } from './overlays';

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

  it('says nothing any more once the app is closed', async () => {
    await openRecord();
    const message = TestBed.inject(Overlays).notify('Ceasul telefonului nu merge bine.');
    // Before Ionic has arrived.
    TestBed.resetTestingModule();

    await expect(message).resolves.toBeUndefined();
  });

  it('says whether there was something to close, for the button of a phone that leads back', async () => {
    const { user, remove } = await openRecord();
    const overlays = TestBed.inject(Overlays);
    expect(overlays.close()).toBe(false);
    await user.click(remove);
    await screen.findByRole('alertdialog');

    expect(overlays.close()).toBe(true);

    await waitFor(() => {
      expect(dialogs()).toHaveLength(0);
    });
    expect(overlays.close()).toBe(false);
    TestBed.inject(HttpTestingController).expectNone(({ method }) => method === 'DELETE');
  });

  it('lets a keyboard scroll a message that is too long for the screen', async () => {
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(300);
    const { user, remove } = await openRecord();
    await user.click(remove);

    const question = await screen.findByRole('alertdialog');
    await waitFor(() => {
      expect(question.querySelector<HTMLElement>('.alert-message')?.tabIndex).toBe(0);
    });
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

    // On a fast machine it has just appeared, and then goes with its page.
    await waitFor(() => {
      expect(dialogs()).toHaveLength(0);
    });
  });

  describe('when our own dialog cannot be downloaded', () => {
    /** Returns what lets the download fail. */
    function holdDownload(): () => void {
      let fail!: (error: Error) => void;
      const download = new Promise((_resolve, reject) => (fail = reject));
      vi.spyOn(Overlays.prototype as unknown as { load(): unknown }, 'load').mockReturnValue(
        download,
      );
      return () => {
        fail(new TypeError('Failed to fetch'));
      };
    }

    it('asks in the words of the browser', async () => {
      const { user, remove } = await openRecord();
      const failDownload = holdDownload();
      const ask = vi.spyOn(window, 'confirm').mockReturnValue(true);

      await user.click(remove);
      failDownload();

      (await nextRequest('DELETE', RECORD_URL)).flush(null);
      expect(ask).toHaveBeenCalledOnce();
    });

    it('says how to get the menu of a phone back', async () => {
      usePhone();
      const user = await openApp('/service-records/record-oil', { as: 'OWNER' });
      (await nextRequest('GET', RECORD_URL)).flush(RECORD);
      const failDownload = holdDownload();
      const tell = vi.spyOn(window, 'alert').mockReturnValue();

      await user.click(await screen.findByRole('button', { name: 'Mai multe acțiuni' }));
      failDownload();

      await waitFor(() => {
        expect(tell).toHaveBeenCalledExactlyOnceWith(
          'Pagina a stat deschisă prea mult. Reîncarc-o și încearcă din nou.',
        );
      });
    });

    it('does not ask on the next page, where yes would still delete', async () => {
      const { user, remove } = await openRecord();
      const failDownload = holdDownload();
      const ask = vi.spyOn(window, 'confirm').mockReturnValue(true);

      await user.click(remove);
      await goBackToList();
      failDownload();
      await new Promise((resolve) => setTimeout(resolve));

      expect(ask).not.toHaveBeenCalled();
      TestBed.inject(HttpTestingController).expectNone(RECORD_URL);
    });
  });

  it('does not hide a bug of our own behind a question of the browser', async () => {
    await openRecord();
    const bug = new Error('a bug in our dialog');
    vi.spyOn(TestBed.inject(AlertController), 'create').mockRejectedValue(bug);
    vi.spyOn(TestBed.inject(ActionSheetController), 'create').mockRejectedValue(bug);
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const tell = vi.spyOn(window, 'alert').mockReturnValue();
    const overlays = TestBed.inject(Overlays);

    const question = overlays.confirm({ title: 'Ștergi?', text: '', confirm: 'Șterge' });
    await expect(question).rejects.toBe(bug);
    await expect(overlays.choose('CJ 12 STF', [])).rejects.toBe(bug);
    expect(ask).not.toHaveBeenCalled();
    expect(tell).not.toHaveBeenCalled();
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
