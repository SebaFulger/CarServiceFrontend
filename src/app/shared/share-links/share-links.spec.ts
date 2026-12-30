import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import {
  bodyOf,
  currentUser,
  loseConnection,
  nextRequest,
  queryOf,
  refuse,
  sessionOf,
} from '../../../testing/api';
import { errorFile, watchDownloads } from '../../../testing/downloads';
import { openApp, textOf } from '../../../testing/open-app';
import { LINK, NO_RECORDS, pageOf, RECORD, VEHICLE } from '../../../testing/records';
import { Role, ServiceRecordStatus, ShareLink } from '../../core/api/models';
import { FileSaver } from '../download/file-saver';
import { LinkSharer } from './link-sharer';

const LINKS = '/api/v1/share-links';
const HISTORY = '/api/v1/vehicles/vehicle-logan/report.pdf';
const JOB = '/api/v1/service-records/record-oil';
const URL_OF_LINK = 'https://carservice.test/s#token-1';

describe('ShareLinks', () => {
  async function openVehicle(
    links: readonly ShareLink[] = [],
    as: Role = 'MECHANIC',
  ): Promise<UserEvent> {
    const user = await openApp('/vehicles/vehicle-logan', { as });
    (await nextRequest('GET', '/api/v1/vehicles/vehicle-logan')).flush(VEHICLE);
    (await nextRequest('GET', '/api/v1/service-records')).flush(NO_RECORDS);
    if (as !== 'READ_ONLY') {
      const request = await nextRequest('GET', LINKS);
      expect(queryOf(request)).toEqual({ vehicleId: 'vehicle-logan', size: '100' });
      request.flush(pageOf(links));
    }
    await screen.findByRole('heading', { name: 'Pentru client' });
    return user;
  }

  async function openJob(status: ServiceRecordStatus, links: readonly ShareLink[] = []) {
    const user = await openApp('/service-records/record-oil', { as: 'OWNER' });
    (await nextRequest('GET', JOB)).flush({ ...RECORD, status });
    (await nextRequest('GET', LINKS)).flush(pageOf(links));
    return user;
  }

  async function make(user: UserEvent): Promise<void> {
    await user.click(await screen.findByRole('button', { name: 'Fă un link' }));
    (await nextRequest('POST', LINKS)).flush({ link: LINK, url: URL_OF_LINK });
    (await nextRequest('GET', LINKS)).flush(pageOf([LINK]));
    await screen.findByLabelText('Linkul pentru client');
  }

  describe('gives a customer the PDF', () => {
    it('of the history, also from someone who may only look', async () => {
      const saved = watchDownloads();
      const user = await openVehicle([], 'READ_ONLY');
      expect(screen.queryByRole('button', { name: 'Fă un link' })).toBeNull();

      await user.click(screen.getByRole('button', { name: 'Descarcă PDF' }));
      const request = await nextRequest('GET', HISTORY);
      expect(request.request.headers.get('Authorization')).toBe('Bearer token-1');
      // The report speaks the language of the shop.
      expect(queryOf(request)).toEqual({});
      request.flush(new Blob(['%PDF-1.7']));

      expect(await screen.findByText('Descărcat: Istoric CJ12STF.pdf')).toBeTruthy();
      expect(saved.map(({ name }) => name)).toEqual(['Istoric CJ12STF.pdf']);
    });

    it('and claims nothing when the sheet of the app was closed', async () => {
      const save = vi.fn().mockResolvedValue(false);
      TestBed.overrideProvider(FileSaver, { useValue: { save } });
      const user = await openVehicle();
      await user.click(screen.getByRole('button', { name: 'Descarcă PDF' }));
      const file = new Blob(['%PDF-1.7']);
      (await nextRequest('GET', HISTORY)).flush(file);

      await waitFor(() => {
        expect(save).toHaveBeenCalledWith(file, 'Istoric CJ12STF.pdf');
      });
      await screen.findByRole('button', { name: 'Descarcă PDF' });
      expect(screen.queryByText(/^Descărcat/)).toBeNull();
    });

    it('of one job', async () => {
      const saved = watchDownloads();
      const user = await openJob('IN_PROGRESS');
      await user.click(await screen.findByRole('button', { name: 'Descarcă PDF' }));
      (await nextRequest('GET', `${JOB}/report.pdf`)).flush(new Blob(['%PDF-1.7']));

      await waitFor(() => {
        expect(saved.map(({ name }) => name)).toEqual(['Lucrare CJ12STF 2026-12-18.pdf']);
      });
    });

    it('with a new token when the old one has expired', async () => {
      const saved = watchDownloads();
      const user = await openVehicle();
      await user.click(screen.getByRole('button', { name: 'Descarcă PDF' }));
      (await nextRequest('GET', HISTORY)).flush(errorFile(401, 'UNAUTHENTICATED'), {
        status: 401,
        statusText: 'Unauthorized',
      });
      (await nextRequest('POST', '/api/v1/auth/refresh')).flush(
        sessionOf(currentUser('MECHANIC'), 'token-2'),
      );
      (await nextRequest('GET', HISTORY)).flush(new Blob(['%PDF-1.7']));

      await waitFor(() => {
        expect(saved).toHaveLength(1);
      });
    });

    it('or says why there is none', async () => {
      const user = await openVehicle();
      await user.click(screen.getByRole('button', { name: 'Descarcă PDF' }));
      (await nextRequest('GET', HISTORY)).flush(errorFile(429, 'RATE_LIMITED'), {
        status: 429,
        statusText: 'Too Many Requests',
        headers: { 'Retry-After': '60' },
      });

      expect(textOf(await screen.findByRole('alert'))).toBe(
        'Prea multe cereri într-un timp scurt. Încearcă din nou peste 1 minut.',
      );
    });
  });

  describe('makes a link', () => {
    it('for as long as it is meant to work, and shows its address', async () => {
      const user = await openVehicle();
      await user.selectOptions(screen.getByLabelText('Cât timp merge linkul'), '7');
      await user.click(screen.getByRole('button', { name: 'Fă un link' }));

      const request = await nextRequest('POST', LINKS);
      expect(bodyOf(request)).toEqual({ vehicleId: 'vehicle-logan', expiresInDays: 7 });
      request.flush({ link: LINK, url: URL_OF_LINK });
      (await nextRequest('GET', LINKS)).flush(pageOf([LINK]));

      const box = await screen.findByLabelText<HTMLInputElement>('Linkul pentru client');
      expect(box.value).toBe(URL_OF_LINK);
      expect(await screen.findByText('Linkul este gata.')).toBeTruthy();
      expect(await screen.findByText(/Făcut pe 20 dec\. 2026/)).toBeTruthy();
    });

    it('that is copied, or selected where the browser copies nothing', async () => {
      const user = await openVehicle();
      await make(user);
      await user.click(screen.getByRole('button', { name: 'Copiază' }));
      expect(await screen.findByText('Linkul a fost copiat.')).toBeTruthy();
      expect(await navigator.clipboard.readText()).toBe(URL_OF_LINK);

      vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new DOMException('No'));
      await user.click(screen.getByRole('button', { name: 'Copiază' }));
      expect(await screen.findByText(/^Browserul nu a copiat linkul/)).toBeTruthy();
      expect(document.activeElement).toBe(screen.getByLabelText('Linkul pentru client'));
    });

    it('that a phone hands to another app', async () => {
      const share = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, { share });
      try {
        const user = await openVehicle();
        await make(user);
        await user.click(screen.getByRole('button', { name: 'Trimite' }));

        expect(share).toHaveBeenCalledWith({
          title: 'Istoricul mașinii CJ 12 STF',
          url: URL_OF_LINK,
        });
        share.mockRejectedValue(new DOMException('Closed', 'AbortError'));
        await user.click(screen.getByRole('button', { name: 'Trimite' }));
        expect(screen.queryByText(/^Nu s-a putut trimite/)).toBeNull();
      } finally {
        Reflect.deleteProperty(navigator, 'share');
      }
    });

    it('that the app hands to the sheet of the phone, and says when that fails', async () => {
      const share = vi.fn().mockRejectedValue(new Error('No sheet'));
      TestBed.overrideProvider(LinkSharer, { useValue: { available: true, share } });
      const user = await openVehicle();
      await make(user);

      await user.click(screen.getByRole('button', { name: 'Trimite' }));

      expect(await screen.findByText(/^Nu s-a putut trimite de aici/)).toBeTruthy();
      expect(share).toHaveBeenCalledWith({
        title: 'Istoricul mașinii CJ 12 STF',
        url: URL_OF_LINK,
      });
    });

    it('for one job, and says when the customer would see nothing yet', async () => {
      const ofJob = { ...LINK, id: 'link-2', serviceRecordId: 'record-oil' };
      const user = await openJob('IN_PROGRESS', [LINK, ofJob]);
      expect(await screen.findByText(/^Lucrarea nu este gata\./)).toBeTruthy();
      expect(await screen.findAllByRole('button', { name: /^Oprește linkul/ })).toHaveLength(1);

      await user.click(screen.getByRole('button', { name: 'Fă un link' }));
      expect(bodyOf(await nextRequest('POST', LINKS))).toEqual({
        vehicleId: 'vehicle-logan',
        serviceRecordId: 'record-oil',
        expiresInDays: 30,
      });
    });

    it('and says what to do when nobody knows whether it was made', async () => {
      const user = await openVehicle();
      await user.click(screen.getByRole('button', { name: 'Fă un link' }));
      loseConnection(await nextRequest('POST', LINKS));

      expect(textOf(await screen.findByRole('alert'))).toContain('Fă alt link.');
      expect(await nextRequest('GET', LINKS)).toBeTruthy();
    });
  });

  it('stops a link after a question', async () => {
    const user = await openVehicle([LINK]);
    await user.click(await screen.findByRole('button', { name: /^Oprește linkul făcut pe 20/ }));
    const question = await screen.findByRole('alertdialog');
    expect(textOf(question)).toContain('Cine îl are nu mai vede nimic.');
    await user.click(within(question).getByRole('button', { name: 'Oprește' }));
    (await nextRequest('DELETE', `${LINKS}/link-1`)).flush(null);
    (await nextRequest('GET', LINKS)).flush(pageOf([]));

    await waitFor(() => {
      expect(screen.queryByText('Linkuri care merg')).toBeNull();
    });
  });

  it('says that someone else has stopped it already', async () => {
    const user = await openVehicle([LINK]);
    await user.click(await screen.findByRole('button', { name: /^Oprește linkul/ }));
    const question = await screen.findByRole('alertdialog');
    await user.click(within(question).getByRole('button', { name: 'Oprește' }));
    refuse(await nextRequest('DELETE', `${LINKS}/link-1`), 404, 'SHARE_LINK_NOT_FOUND');

    expect(textOf(await screen.findByRole('alert'))).toContain('Linkul nu mai există.');
  });

  it('tells which links show only one job, and asks for none that it may not see', async () => {
    await openVehicle([{ ...LINK, serviceRecordId: 'record-oil' }]);
    const link = await screen.findByRole('link', { name: 'Doar o lucrare' });
    expect(link.getAttribute('href')).toBe('/service-records/record-oil');
    TestBed.inject(HttpTestingController).expectNone(LINKS);
  });
});
