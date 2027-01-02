import { HttpEventType } from '@angular/common/http';
import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import {
  currentUser,
  keyOf,
  loseConnection,
  nextRequest,
  queryOf,
  refuse,
  sessionOf,
} from '../../../testing/api';
import { FakePageMemory } from '../../../testing/fake-page-memory';
import { usePhone } from '../../../testing/media';
import { drawn, openApp, reloadApp, textOf } from '../../../testing/open-app';
import { drawPhotos, jpeg, pdf } from '../../../testing/photos';
import { NO_RECORDS, pageOf, PHOTO, RECORD, VEHICLE } from '../../../testing/records';
import { Attachment, Role } from '../../core/api/models';
import { PAGE_MEMORY } from '../../core/device/page-memory';

const FILES = '/api/v1/attachments';
const UPLOAD = '/api/v1/uploads/attachments';
const FEATURES = '/api/v1/features';
const JOB = '/api/v1/service-records/record-oil';
const REFRESH = '/api/v1/auth/refresh';

const OWN: Attachment = {
  ...PHOTO,
  uploadedBy: { id: 'user-ioana', fullName: 'Ioana Șerban' },
};
const INVOICE: Attachment = {
  ...PHOTO,
  id: 'invoice',
  kind: 'OTHER',
  fileName: 'Factura 1042.pdf',
  contentType: 'application/pdf',
  sizeBytes: 1_400_000,
  url: 'http://storage.test/invoice?signature=1',
};

describe('Attachments', () => {
  beforeEach(() => {
    drawPhotos();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  async function openJob(
    files: readonly Attachment[] = [],
    as: Role = 'MECHANIC',
  ): Promise<UserEvent> {
    const user = await openApp('/service-records/record-oil', { as });
    (await nextRequest('GET', JOB)).flush(RECORD);
    (await nextRequest('GET', FILES)).flush(pageOf(files));
    await screen.findByRole('heading', { name: 'Poze și documente' });
    return user;
  }

  /** Chooses files as the window of the phone hands them over. */
  function choose(...files: readonly File[]): void {
    const [picker] = document.querySelectorAll<HTMLInputElement>('input[type=file]');
    Object.defineProperty(picker, 'files', { value: files, configurable: true });
    picker.dispatchEvent(new Event('change'));
  }

  function photos(count: number): File[] {
    return Array.from({ length: count }, () => jpeg());
  }

  function save(request: TestRequest, id = 'photo-1'): void {
    const { size, type } = request.request.body as Blob;
    request.flush({ ...OWN, id, sizeBytes: size, contentType: type });
  }

  function waitingFiles(): string[] {
    const list = screen.queryByRole('list', { name: 'Fișiere nesalvate încă' });
    return list ? within(list).getAllByRole('listitem').map(textOf) : [];
  }

  function comeBack(): void {
    window.dispatchEvent(new Event('online'));
  }

  async function noRequest(url: string): Promise<void> {
    await drawn();
    TestBed.inject(HttpTestingController).expectNone(url);
  }

  describe('shows', () => {
    it('photos with a name that says something, and documents with their own', async () => {
      await openJob([PHOTO, INVOICE]);

      const photo = await screen.findByRole('link', {
        name: 'Poza 1: Înainte, 18 dec. 2026, Vlad Stănescu',
      });
      expect(photo.getAttribute('href')).toBe('http://storage.test/photo-pads?signature=1');
      const invoice = screen.getByRole('link', { name: 'Factura 1042.pdf' });
      expect(invoice.getAttribute('href')).toBe('http://storage.test/invoice?signature=1');
      expect(screen.getByText('1,4 MB')).toBeTruthy();
      expect(screen.getByText('2 fișiere')).toBeTruthy();
    });

    it('that there are none', async () => {
      await openJob();

      expect(await screen.findByText('Nicio poză și niciun document încă.')).toBeTruthy();
    });

    it('what went wrong, and tries again', async () => {
      const user = await openApp('/service-records/record-oil', { as: 'MECHANIC' });
      (await nextRequest('GET', JOB)).flush(RECORD);
      loseConnection(await nextRequest('GET', FILES));

      await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
      (await nextRequest('GET', FILES)).flush(pageOf([PHOTO]));

      expect(await screen.findByRole('link', { name: /^Poza 1/ })).toBeTruthy();
    });

    it('once that there is no storage, and offers nothing that needs it', async () => {
      await openApp('/service-records/record-oil', { as: 'OWNER' });
      (await nextRequest('GET', JOB)).flush(RECORD);
      refuse(await nextRequest('GET', FILES), 503, 'UPLOADS_UNAVAILABLE');

      expect(
        await screen.findByText(
          'Pozele și documentele nu merg acum. Restul aplicației merge ca de obicei.',
        ),
      ).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Alege fișiere' })).toBeNull();
      expect(screen.getByText('Schimb ulei și filtre')).toBeTruthy();
    });

    it('that nothing can be added while uploads are switched off, and what is there', async () => {
      await openJob([PHOTO]);
      (await nextRequest('GET', FEATURES)).flush({ registration: true, uploads: false });

      expect(await screen.findByText(/^Acum nu se pot adăuga poze și documente/)).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Alege fișiere' })).toBeNull();
      expect(screen.getByRole('link', { name: /^Poza 1/ })).toBeTruthy();
    });

    it('nothing about switches to somebody who may not add anything', async () => {
      await openJob([PHOTO], 'READ_ONLY');

      await noRequest(FEATURES);
    });

    it('everything of a vehicle, and which job a photo is from', async () => {
      await openApp('/vehicles/vehicle-logan', { as: 'READ_ONLY' });
      (await nextRequest('GET', '/api/v1/vehicles/vehicle-logan')).flush(VEHICLE);
      (await nextRequest('GET', '/api/v1/service-records')).flush(NO_RECORDS);
      const request = await nextRequest('GET', FILES);
      expect(queryOf(request)).toEqual({ vehicleId: 'vehicle-logan', page: '0', size: '24' });
      request.flush(pageOf([PHOTO]));

      const work = await screen.findByRole('link', { name: 'Vezi lucrarea' });
      expect(work.getAttribute('href')).toBe('/service-records/record-oil');
      expect(screen.queryByRole('button', { name: 'Alege fișiere' })).toBeNull();
      expect(screen.queryByRole('button', { name: /^Șterge:/ })).toBeNull();
    });

    it('older files on another page', async () => {
      const user = await openApp('/service-records/record-oil', { as: 'READ_ONLY' });
      (await nextRequest('GET', JOB)).flush(RECORD);
      const first = { ...pageOf([PHOTO]), totalItems: 30, size: 24, totalPages: 2 };
      (await nextRequest('GET', FILES)).flush(first);

      await user.click(await screen.findByRole('button', { name: 'Mai vechi' }));

      const next = await nextRequest('GET', FILES);
      expect(queryOf(next)).toMatchObject({ page: '1' });
      next.flush({ ...first, page: 1, items: [INVOICE] });
      expect(await screen.findByRole('link', { name: 'Factura 1042.pdf' })).toBeTruthy();
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: 'Poze și documente' }),
      );
    });
  });

  describe('sends', () => {
    it('a photo of the job, says how far it is, and shows it once it is saved', async () => {
      const user = await openJob();
      await user.click(screen.getByRole('radio', { name: 'După' }));
      choose(jpeg({ name: 'IMG_2041.HEIC' }));

      const request = await nextRequest('POST', UPLOAD);
      expect(queryOf(request)).toEqual({
        vehicleId: 'vehicle-logan',
        serviceRecordId: 'record-oil',
        kind: 'AFTER',
        fileName: 'IMG_2041.jpg',
      });
      const body = request.request.body as Blob;
      expect([body.type, body.size]).toEqual(['image/jpeg', 1001]);
      request.event({ type: HttpEventType.UploadProgress, loaded: 430, total: 1001 });

      await waitFor(() => {
        expect(waitingFiles()).toEqual(['1. IMG_2041.jpg Se trimite, 42%']);
      });
      expect(screen.getByRole('progressbar').getAttribute('value')).toBe('42');
      request.event({ type: HttpEventType.UploadProgress, loaded: 1001, total: 1001 });
      expect(await screen.findByText('Se verifică…')).toBeTruthy();
      save(request);

      expect(await screen.findByRole('link', { name: /^Poza 1/ })).toBeTruthy();
      expect(waitingFiles()).toEqual([]);
      expect(screen.getByText('Salvat: 1 fișier.').getAttribute('role')).toBe('status');
    });

    it('a photo from the camera of a phone', async () => {
      usePhone();
      await openJob();

      expect(screen.getByRole('button', { name: 'Fă o poză' })).toBeTruthy();
      const camera = document.querySelector('input[capture=environment]');
      expect(camera?.getAttribute('accept')).toBe('image/*');
    });

    it('one file after the other, and says which are saved', async () => {
      await openJob();
      choose(...photos(3));

      const first = await nextRequest('POST', UPLOAD);
      await waitFor(() => {
        expect(waitingFiles()[2]).toBe('3. image.jpg Așteaptă, nu este salvat încă');
      });
      await noRequest(UPLOAD);
      save(first);
      const second = await nextRequest('POST', UPLOAD);

      expect(screen.getByText('Salvate până acum: 1 din 3.')).toBeTruthy();
      expect(waitingFiles()).toHaveLength(2);
      save(second, 'photo-2');
      save(await nextRequest('POST', UPLOAD), 'photo-3');
      expect(await screen.findByText('Salvat: 3 fișiere.')).toBeTruthy();
      expect(screen.getAllByRole('link', { name: /^Poza/ })).toHaveLength(3);
    });

    it('a PDF by what it is and not by its name', async () => {
      await openJob();
      choose(pdf('factura.png'));

      const request = await nextRequest('POST', UPLOAD);
      expect((request.request.body as Blob).type).toBe('application/pdf');
      expect(queryOf(request)).toMatchObject({ fileName: 'factura.pdf' });
    });

    it('nothing that the server would refuse, and says why', async () => {
      await openJob();
      choose(
        new File(['<script>'], 'note.txt', { type: 'text/plain' }),
        pdf('scanare.pdf', 10 * 1024 * 1024 + 1),
      );

      await waitFor(() => {
        expect(waitingFiles()).toEqual([
          '1. note.txt Merg doar poze și PDF-uri.',
          '2. scanare.pdf Fișierul este prea mare. Un PDF poate avea cel mult 10 MB.',
        ]);
      });
      await noRequest(UPLOAD);
    });

    it('no photo that this browser cannot open, and says what helps', async () => {
      drawPhotos({ unreadable: true });
      await openJob();
      choose(new File(['\0\0\0\x18ftypheic'], 'IMG_1.HEIC'), jpeg());

      await waitFor(() => {
        const [heic, damaged] = waitingFiles();
        expect(heic).toContain('formatul HEIC, pe care browserul acesta nu îl deschide');
        expect(damaged).toContain('Poza nu s-a putut deschide aici');
      });
    });

    it('with a new token if the old one would not last until the file has arrived', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      await openJob();
      vi.setSystemTime(Date.now() + 11 * 60_000);
      choose(jpeg());

      const refresh = await nextRequest('POST', REFRESH);
      await noRequest(UPLOAD);
      refresh.flush(sessionOf(currentUser('MECHANIC'), 'token-2'));

      const request = await nextRequest('POST', UPLOAD);
      expect(request.request.headers.get('Authorization')).toBe('Bearer token-2');
    });
  });

  describe('without a signal', () => {
    it('keeps the files, says so once, and goes on by itself', async () => {
      await openJob();
      choose(...photos(2));
      loseConnection(await nextRequest('POST', UPLOAD));

      expect(await screen.findByText(/^Nu ajungem la server\. Fișierele de mai jos/)).toBeTruthy();
      expect(waitingFiles()).toEqual([
        '1. image.jpg Așteaptă, nu este salvat încă',
        '2. image.jpg Așteaptă, nu este salvat încă',
      ]);
      await noRequest(UPLOAD);

      comeBack();
      // The first attempt may have worked.
      (await nextRequest('GET', FILES)).flush(pageOf([]));
      save(await nextRequest('POST', UPLOAD));
      save(await nextRequest('POST', UPLOAD), 'photo-2');

      expect(await screen.findByText('Salvat: 2 fișiere.')).toBeTruthy();
      expect(screen.queryByText(/^Nu ajungem la server/)).toBeNull();
    });

    it('does not save a photo twice whose answer was lost', async () => {
      await openJob();
      choose(...photos(2));
      const lost = await nextRequest('POST', UPLOAD);
      const { size } = lost.request.body as Blob;
      loseConnection(lost);
      await screen.findByText(/^Nu ajungem la server/);

      comeBack();
      const saved = { ...OWN, id: 'photo-1', sizeBytes: size };
      (await nextRequest('GET', FILES)).flush(pageOf([saved, PHOTO]));

      // The next one is another photo of the same name.
      const second = await nextRequest('POST', UPLOAD);
      expect((second.request.body as Blob).size).not.toBe(size);
      save(second, 'photo-2');
      expect(await screen.findByText('Salvat: 2 fișiere.')).toBeTruthy();
    });

    it('shows a photo once that turns out to be in the list already', async () => {
      const saved = { ...OWN, sizeBytes: 1001 };
      await openJob([saved]);
      choose(jpeg());
      loseConnection(await nextRequest('POST', UPLOAD));
      await screen.findByText(/^Nu ajungem la server/);
      comeBack();
      (await nextRequest('GET', FILES)).flush(pageOf([saved]));

      expect(await screen.findByText('Salvat: 1 fișier.')).toBeTruthy();
      expect(screen.getAllByRole('link', { name: /^Poza/ })).toHaveLength(1);
    });

    it('sends a photo under its own key until it is saved', async () => {
      await openJob();
      choose(...photos(2));
      const lost = await nextRequest('POST', UPLOAD);
      loseConnection(lost);
      await screen.findByText(/^Nu ajungem la server/);

      comeBack();
      (await nextRequest('GET', FILES)).flush(pageOf([]));
      const again = await nextRequest('POST', UPLOAD);
      expect(keyOf(again)).toBe(keyOf(lost));
      save(again);

      expect(keyOf(await nextRequest('POST', UPLOAD))).not.toBe(keyOf(lost));
    });

    it('tries again when the phone is unlocked', async () => {
      await openJob();
      choose(jpeg());
      loseConnection(await nextRequest('POST', UPLOAD));
      await screen.findByText(/^Nu ajungem la server/);

      document.dispatchEvent(new Event('visibilitychange'));

      expect(await nextRequest('GET', FILES)).toBeTruthy();
    });

    it('lets the others pass when one file never arrives although the server answers', async () => {
      const user = await openJob();
      choose(...photos(2));
      loseConnection(await nextRequest('POST', UPLOAD));
      for (let attempt = 0; attempt < 3; attempt++) {
        await screen.findByText(/^Nu ajungem la server/);
        comeBack();
        (await nextRequest('GET', FILES)).flush(pageOf([]));
        loseConnection(await nextRequest('POST', UPLOAD));
        await drawn();
      }

      save(await nextRequest('POST', UPLOAD), 'photo-2');
      await waitFor(() => {
        expect(waitingFiles()).toHaveLength(1);
      });
      expect(waitingFiles()[0]).toContain('Fișierul nu a ajuns la server, deși restul merge.');
      expect(screen.getByText('Salvate până acum: 1 din 2.')).toBeTruthy();

      await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
      (await nextRequest('GET', FILES)).flush(pageOf([]));
      save(await nextRequest('POST', UPLOAD));
      expect(await screen.findByText('Salvat: 2 fișiere.')).toBeTruthy();
    });
  });

  describe('when the server refuses', () => {
    it('says once that files do not work now, and sends the rest later', async () => {
      const user = await openJob();
      choose(...photos(3));
      refuse(await nextRequest('POST', UPLOAD), 503, 'UPLOADS_UNAVAILABLE');

      expect(await screen.findAllByText(/^Pozele și documentele nu merg acum/)).toHaveLength(1);
      expect(waitingFiles()).toHaveLength(3);
      await noRequest(UPLOAD);

      await user.click(screen.getByRole('button', { name: 'Încearcă acum' }));
      save(await nextRequest('POST', UPLOAD));
      expect(await screen.findByText('Salvate până acum: 1 din 3.')).toBeTruthy();
    });

    it('keeps the photos when the queue of a phone is full, and says what to do', async () => {
      await openJob();
      choose(...photos(2));
      refuse(await nextRequest('POST', UPLOAD), 507, 'OUTBOX_FULL');

      expect(await screen.findByText(/^Pe telefon așteaptă deja 100 de poze/)).toBeTruthy();
      expect(waitingFiles()).toHaveLength(2);
      await noRequest(UPLOAD);
    });

    it('says what is wrong with a file next to it, and goes on with the next', async () => {
      await openJob();
      choose(pdf(), jpeg());
      refuse(await nextRequest('POST', UPLOAD), 400, 'FILE_NOT_ACCEPTED');

      save(await nextRequest('POST', UPLOAD));
      await waitFor(() => {
        expect(waitingFiles()).toHaveLength(1);
      });
      expect(waitingFiles()[0]).toContain('Serverul nu a acceptat fișierul.');
    });

    it('sends all photos in the end when four phones share one address, and alarms nobody', async () => {
      await openJob();
      vi.useFakeTimers({ shouldAdvanceTime: true });
      choose(...photos(2));
      // As nginx answers the fourth upload at once, twice in a row.
      for (const pause of [5_000, 15_000]) {
        refuse(await nextRequest('POST', UPLOAD), 429, 'RATE_LIMITED', {
          headers: { 'Retry-After': '1' },
        });
        await screen.findByText(/așteaptă și pleacă singure/);
        expect(screen.queryByRole('alert')).toBeNull();
        expect(waitingFiles()).toHaveLength(2);
        await vi.advanceTimersByTimeAsync(pause);
      }

      save(await nextRequest('POST', UPLOAD));
      save(await nextRequest('POST', UPLOAD), 'photo-2');
      expect(await screen.findByText('Salvat: 2 fișiere.')).toBeTruthy();
      expect(screen.queryByText(/așteaptă și pleacă singure/)).toBeNull();
    });

    it('waits as long as it says when others are sending too', async () => {
      await openJob();
      vi.useFakeTimers({ shouldAdvanceTime: true });
      choose(jpeg());
      refuse(await nextRequest('POST', UPLOAD), 429, 'RATE_LIMITED', {
        headers: { 'Retry-After': '20' },
      });
      await screen.findByText(/^Serverul primește acum multe fișiere deodată\./);

      await vi.advanceTimersByTimeAsync(18_000);
      TestBed.inject(HttpTestingController).expectNone(UPLOAD);
      await vi.advanceTimersByTimeAsync(3_000);

      save(await nextRequest('POST', UPLOAD));
      expect(await screen.findByText('Salvat: 1 fișier.')).toBeTruthy();
    });
  });

  describe('files that are not saved yet', () => {
    it('are given up only after a question', async () => {
      const user = await openJob();
      choose(...photos(2));
      const first = await nextRequest('POST', UPLOAD);
      await user.click(await screen.findByRole('button', { name: 'Renunță la fișierul 1' }));
      const question = await screen.findByRole('alertdialog');
      expect(textOf(question)).toContain('nu rămâne nici în telefon');
      expect(within(question).getByRole('button', { name: 'Păstrează-l' })).toBeTruthy();
      await user.click(within(question).getByRole('button', { name: 'Renunță la fișier' }));

      await waitFor(() => {
        expect(first.cancelled).toBe(true);
      });
      save(await nextRequest('POST', UPLOAD), 'photo-2');
      expect(await screen.findByText('Salvat: 1 fișier.')).toBeTruthy();
    });

    it('go on while the person is on another page, which says so', async () => {
      const user = await openJob();
      choose(...photos(2));
      const first = await nextRequest('POST', UPLOAD);
      await user.click(screen.getByRole('link', { name: 'Clienți' }));

      expect(
        await screen.findByText(/^\s*Pentru CJ 12 STF nu sunt salvate încă: 2 fișiere\./),
      ).toBeTruthy();
      const link = screen.getByRole('link', { name: 'Vezi unde' });
      expect(link.getAttribute('href')).toBe('/service-records/record-oil');
      save(first);
      save(await nextRequest('POST', UPLOAD), 'photo-2');
      await waitFor(() => {
        expect(screen.queryByRole('link', { name: 'Vezi unde' })).toBeNull();
      });
    });

    it('keep the browser from closing the page without a question', async () => {
      await openJob();
      const closing = () => {
        const event = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      };
      expect(closing()).toBe(false);
      choose(jpeg());
      const request = await nextRequest('POST', UPLOAD);
      expect(closing()).toBe(true);

      save(request);
      await screen.findByText('Salvat: 1 fișier.');
      expect(closing()).toBe(false);
    });

    it('are named when the phone has closed the page meanwhile', async () => {
      const user = await openJob();
      choose(...photos(3));
      save(await nextRequest('POST', UPLOAD));
      await nextRequest('POST', UPLOAD);

      await reloadApp('MECHANIC');
      (await nextRequest('GET', JOB)).flush(RECORD);
      (await nextRequest('GET', FILES)).flush(pageOf([OWN]));

      expect(await screen.findByText(/Posibil lipsă: 2 fișiere\./)).toBeTruthy();
      await user.click(screen.getByRole('button', { name: 'Am înțeles' }));
      await waitFor(() => {
        expect(screen.queryByText(/Posibil lipsă/)).toBeNull();
      });
      expect(sessionStorage.length).toBe(0);
    });

    it('are named when a phone has stopped the app behind the camera', async () => {
      const memory = new FakePageMemory();
      TestBed.overrideProvider(PAGE_MEMORY, { useValue: memory });
      usePhone();
      const user = await openJob();
      const camera = document.querySelector<HTMLInputElement>('input[capture]');
      vi.spyOn(camera ?? new HTMLInputElement(), 'click').mockReturnValue();
      await user.click(screen.getByRole('button', { name: 'Fă o poză' }));
      memory.restart();
      TestBed.resetTestingModule();
      document.body.replaceChildren();
      TestBed.overrideProvider(PAGE_MEMORY, { useValue: memory });
      const later = await openApp('/account', { as: 'MECHANIC' });

      expect(await screen.findByText(/Posibil lipsă: 1 fișier\./)).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Vezi unde' }).getAttribute('href')).toBe(
        `/service-records/${RECORD.id}`,
      );
      // Closing the camera without a photo is no loss.
      await later.click(screen.getByRole('link', { name: 'Vezi unde' }));
      (await nextRequest('GET', JOB)).flush(RECORD);
      await later.click(await screen.findByRole('button', { name: 'Am înțeles' }));
      const again = document.querySelector<HTMLInputElement>('input[capture]');
      vi.spyOn(again ?? new HTMLInputElement(), 'click').mockReturnValue();
      await later.click(screen.getByRole('button', { name: 'Fă o poză' }));
      expect(memory.written.files).toMatchObject({ pages: [`/service-records/${RECORD.id}`] });
      again?.dispatchEvent(new Event('cancel'));
      expect(memory.written.files).toBeUndefined();
    });

    it('are asked about before someone signs out, and are gone after it', async () => {
      const user = await openJob();
      choose(jpeg());
      const request = await nextRequest('POST', UPLOAD);
      await user.click(screen.getByRole('link', { name: /^Cont/ }));
      await user.click(await screen.findByRole('button', { name: 'Ieși din cont' }));
      const question = await screen.findByRole('alertdialog');
      expect(textOf(question)).toContain(
        'Nu sunt salvate încă: 1 fișier. Dacă ieși acum, se pierd.',
      );
      await user.click(within(question).getByRole('button', { name: 'Ieși din cont' }));
      (await nextRequest('POST', '/api/v1/auth/logout')).flush(null);

      await screen.findByRole('heading', { name: 'Intră în cont' });
      expect(request.cancelled).toBe(true);
      expect(sessionStorage.length).toBe(0);
    });
  });

  describe('addresses that work for five minutes', () => {
    it('are renewed while the page is open, without loading the photos again', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await openJob([PHOTO, INVOICE]);
      const image = await screen.findByRole('img', { name: /^Poza 1/ });

      await vi.advanceTimersByTimeAsync(4 * 60_000 + 30_000);
      (await nextRequest('GET', FILES)).flush(
        pageOf([
          { ...PHOTO, url: 'http://storage.test/photo-pads?signature=2' },
          { ...INVOICE, url: 'http://storage.test/invoice?signature=2' },
        ]),
      );

      await waitFor(() => {
        expect(
          screen.getByRole('link', { name: 'Factura 1042.pdf' }).getAttribute('href'),
        ).toContain('signature=2');
      });
      expect(image.getAttribute('src')).toBe('http://storage.test/photo-pads?signature=1');

      // Scrolled into view only now, when the first address is over.
      image.dispatchEvent(new Event('error'));
      await waitFor(() => {
        expect(image.getAttribute('src')).toBe('http://storage.test/photo-pads?signature=2');
      });
    });

    it('are asked for once more when a phone wakes up and someone taps at once', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const user = await openJob([INVOICE]);
      const replace = vi.fn();
      vi.spyOn(window, 'open').mockReturnValue({ location: { replace } } as unknown as Window);
      vi.setSystemTime(Date.now() + 6 * 60_000);

      await user.click(await screen.findByRole('link', { name: 'Factura 1042.pdf' }));
      (await nextRequest('GET', FILES)).flush(
        pageOf([{ ...INVOICE, url: 'http://storage.test/invoice?signature=3' }]),
      );

      await waitFor(() => {
        expect(replace).toHaveBeenCalledWith('http://storage.test/invoice?signature=3');
      });
    });

    it('say so when the file could not be shown', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const user = await openJob([INVOICE]);
      const close = vi.fn();
      vi.spyOn(window, 'open').mockReturnValue({ close } as unknown as Window);
      vi.setSystemTime(Date.now() + 6 * 60_000);

      await user.click(await screen.findByRole('link', { name: 'Factura 1042.pdf' }));
      loseConnection(await nextRequest('GET', FILES));

      await waitFor(() => {
        expect(document.querySelector('ion-toast')?.message).toMatch(/^Fișierul nu s-a deschis/);
      });
      expect(close).toHaveBeenCalledOnce();
    });

    it('stay on the page when there is no signal to renew them', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await openJob([PHOTO]);
      await screen.findByRole('img', { name: /^Poza 1/ });

      await vi.advanceTimersByTimeAsync(4 * 60_000 + 30_000);
      loseConnection(await nextRequest('GET', FILES));
      await drawn();

      expect(screen.getByRole('img', { name: /^Poza 1/ })).toBeTruthy();
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('say it when a photo does not load although its address is new', async () => {
      await openJob([PHOTO]);
      (await screen.findByRole('img', { name: /^Poza 1/ })).dispatchEvent(new Event('error'));

      expect(await screen.findByText('Poza nu s-a încărcat')).toBeTruthy();
    });
  });

  describe('deletes', () => {
    it('what the mechanic has added, and nothing of others', async () => {
      const user = await openJob([OWN, { ...PHOTO, id: 'photo-of-vlad' }]);

      const [button, ...others] = await screen.findAllByRole('button', { name: /^Șterge:/ });
      expect(others).toEqual([]);
      await user.click(button);
      const question = await screen.findByRole('alertdialog');
      expect(textOf(question)).toContain('Ștergi poza?');
      await user.click(within(question).getByRole('button', { name: 'Șterge fișierul' }));
      (await nextRequest('DELETE', `${FILES}/photo-pads`)).flush(null);

      await waitFor(() => {
        expect(screen.getAllByRole('link', { name: /^Poza/ })).toHaveLength(1);
      });
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: 'Poze și documente' }),
      );
    });

    it('anything for an owner, and says when it was gone already', async () => {
      const user = await openJob([INVOICE], 'OWNER');
      await user.click(await screen.findByRole('button', { name: 'Șterge: Factura 1042.pdf' }));
      const question = await screen.findByRole('alertdialog');
      await user.click(within(question).getByRole('button', { name: 'Șterge fișierul' }));
      refuse(await nextRequest('DELETE', `${FILES}/invoice`), 404, 'ATTACHMENT_NOT_FOUND');

      expect(textOf(await screen.findByRole('alert'))).toContain('Fișierul nu mai există.');
    });
  });
});
