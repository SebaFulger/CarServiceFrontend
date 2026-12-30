import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { loseConnection, nextRequest } from '../../testing/api';
import { eventually } from '../../testing/eventually';
import { FakePhone } from '../../testing/fake-phone';
import { install, letIn, openPhoneApp } from '../../testing/open-phone-app';
import { drawPhotos, jpeg } from '../../testing/photos';
import { RECORD, TEMPLATE, VEHICLE } from '../../testing/records';
import { OUTBOX } from '../core/device/outbox';
import { Uploads } from '../shared/attachments/uploads';

const MINUTE = 60_000;
const NOW = Date.parse('2026-12-30T12:00:00Z');
const COPY = {
  complete: true,
  vehicles: [VEHICLE],
  serviceRecords: [RECORD],
  jobTemplates: [TEMPLATE],
};

const phone = new FakePhone('android');

/** What can wait is a job, a change and a photo, for as long as the copy can be used (ADR 0017). */
describe('a photo that is taken without a signal', () => {
  beforeEach(async () => {
    phone.reset();
    drawPhotos();
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    Object.assign(URL, { createObjectURL: () => 'blob:photo', revokeObjectURL: () => undefined });
    install(phone, 'refresh-1');
    phone.keep('lock.user-ioana', 'off');
    await openPhoneApp();
    await letIn();
    const copy = await nextRequest('GET', '/api/v1/offline-copy');
    copy.flush(COPY, { headers: { ETag: '"one"', Date: new Date(NOW).toUTCString() } });
    await eventually(() => {
      expect([...phone.files.keys()].some((path) => path.includes('/person.'))).toBe(true);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  /** Loses whatever the app asks for, until something waits on the phone. */
  async function loseEverything(): Promise<void> {
    const server = TestBed.inject(HttpTestingController);
    for (let tries = 0; tries < 100 && !TestBed.inject(OUTBOX)?.entries().length; tries++) {
      server
        .match(() => true)
        .filter(({ cancelled }) => !cancelled)
        .forEach(loseConnection);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  function takePhoto(): void {
    const place = {
      vehicleId: VEHICLE.id,
      serviceRecordId: RECORD.id,
      plate: VEHICLE.licensePlate,
      address: `/service-records/${RECORD.id}`,
    };
    TestBed.inject(Uploads).add(place, 'BEFORE', [jpeg()]);
  }

  async function expectKept(): Promise<void> {
    await loseEverything();
    expect(TestBed.inject(OUTBOX)?.entries()).toMatchObject([{ kind: 'photo' }]);
    expect([...phone.files.keys()].some((path) => path.includes('/photo-'))).toBe(true);
  }

  it('is kept on the phone, also when the access of a quarter of an hour is over', async () => {
    loseConnection(await nextRequest('GET', '/api/v1/vehicles'));
    vi.spyOn(Date, 'now').mockReturnValue(NOW + 15 * MINUTE);
    takePhoto();

    await expectKept();
  });
});
