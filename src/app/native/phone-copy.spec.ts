import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { eventually } from '../../testing/eventually';
import { currentUser, loseConnection, nextRequest, refuse } from '../../testing/api';
import { FakePhone } from '../../testing/fake-phone';
import { install, letIn, openPhoneApp, phoneSession } from '../../testing/open-phone-app';
import { APPOINTMENT, RECORD, TEMPLATE, VEHICLE } from '../../testing/records';
import { DocumentsApi } from '../core/api/documents-api';
import { Calendar } from '../core/api/models';
import { toProblem } from '../core/api/problem';
import { UsersApi } from '../core/api/users-api';
import { VehiclesApi } from '../core/api/vehicles-api';
import { OFFLINE_COPY } from '../core/device/offline-copy';
import { Session } from '../core/session/session';
import { SessionKeeper } from '../core/session/session-keeper';

const COPY_ADDRESS = '/api/v1/offline-copy';
const COPY = {
  complete: true,
  vehicles: [VEHICLE],
  serviceRecords: [RECORD],
  jobTemplates: [TEMPLATE],
};
const HOUR = 60 * 60_000;
const NOW = Date.parse('2026-12-30T12:00:00Z');

const phone = new FakePhone('ios');

describe('the copy for places without a signal', () => {
  beforeEach(() => {
    phone.reset();
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
  });

  const filesOf = (name: string) =>
    [...phone.files.keys()].filter((path) => path.includes(`/${name}.`));

  async function start(): Promise<void> {
    install(phone, 'refresh-1');
    phone.keep('lock.user-ioana', 'off');
    await openPhoneApp();
    await letIn();
  }

  async function withCopy(copy: object = COPY, etag = '"one"'): Promise<void> {
    await start();
    (await nextRequest('GET', COPY_ADDRESS)).flush(copy, { headers: { ETag: etag } });
    await eventually(() => {
      expect(filesOf('person')).toHaveLength(1);
    });
  }

  /** What a page asks for. */
  function listVehicles(q = 'cj12') {
    return firstValueFrom(TestBed.inject(VehiclesApi).list({ q }));
  }

  async function noSignal(path = '/api/v1/vehicles'): Promise<void> {
    loseConnection(
      await eventually(async () => {
        const request = await nextRequest('GET', path);
        return request;
      }),
    );
  }

  const asOf = () => TestBed.inject(OFFLINE_COPY)?.asOf();

  it('is fetched after signing in, and nobody can read it in the files of the phone', async () => {
    await withCopy();

    const kept = [...phone.files.entries()].filter(([path]) => path.includes('people/user-ioana'));
    expect(kept).toHaveLength(2);
    for (const [, { data }] of kept) {
      expect(atob(data as string)).not.toContain('Logan');
      expect(atob(data as string)).not.toContain('ioana');
    }
    // Library/NoCloud on iOS, which is in no backup.
    expect(kept.every(([path]) => path.startsWith('LIBRARY_NO_CLOUD/'))).toBe(true);
  });

  it('answers when the server cannot be reached, and says how old it is', async () => {
    await withCopy();
    expect(asOf()).toBeUndefined();

    const vehicles = listVehicles();
    await noSignal();
    expect(await vehicles).toMatchObject({ items: [VEHICLE], totalItems: 1 });
    expect(asOf()).toBe(NOW);

    const later = listVehicles();
    (await nextRequest('GET', '/api/v1/vehicles')).flush({ items: [], totalItems: 0 });
    expect(await later).toMatchObject({ totalItems: 0 });
    expect(asOf()).toBeUndefined();
  });

  it('cannot say everything, and then the page hears that there is no signal', async () => {
    await withCopy();
    const report = firstValueFrom(TestBed.inject(DocumentsApi).vehicleReport('vehicle-logan'));
    const problem = report.then(
      () => undefined,
      (error: unknown) => toProblem(error).code,
    );
    await noSignal('/api/v1/vehicles/vehicle-logan/report.pdf');

    expect(await problem).toBe('OFFLINE');
    expect(asOf()).toBe(NOW);
  });

  it('has the appointments of four days on the clock of the shop, also after a start', async () => {
    const { PhoneCopy } = await import('./phone-copy');
    const calendarOf = async (day: string) => {
      const query = new Map(Object.entries({ from: day, to: day }));
      const answer = await TestBed.inject(PhoneCopy).answer({ path: '/appointments', query });
      return (answer as Calendar | undefined)?.appointments.map(({ id }) => id);
    };
    const appointments = ['2026-12-31', '2027-01-03'].map((day) => ({
      ...APPOINTMENT,
      id: `on-${day}`,
      day,
    }));
    // Half past midnight on Thursday in Romania, and still Wednesday in UTC.
    const thursday = Date.parse('2026-12-30T22:30:00Z');
    vi.spyOn(Date, 'now').mockReturnValue(thursday);
    await withCopy({ ...COPY, appointments });

    // Two days later nothing has been heard since. What was not in the copy is not in it now.
    for (const now of [thursday, thursday + 48 * HOUR]) {
      TestBed.resetTestingModule();
      vi.spyOn(Date, 'now').mockReturnValue(now);
      await openPhoneApp();
      await TestBed.inject(SessionKeeper).remembered();

      expect(await calendarOf('2026-12-30')).toBeUndefined();
      expect(await calendarOf('2026-12-31')).toEqual(['on-2026-12-31']);
      expect(await calendarOf('2027-01-01')).toEqual([]);
      expect(await calendarOf('2027-01-03')).toEqual(['on-2027-01-03']);
      expect(await calendarOf('2027-01-04')).toBeUndefined();
    }
  });

  describe('begins with the day on which the server made it', () => {
    /** Half a minute before Thursday begins in Romania, and as long after that. */
    const ASKED = Date.parse('2026-12-30T21:59:30Z');
    const READ = ASKED + 60_000;
    const MADE = { ETag: '"one"', Date: new Date(ASKED).toUTCString() };

    async function daysOf(): Promise<boolean[]> {
      const { PhoneCopy } = await import('./phone-copy');
      const has = async (day: string) => {
        const query = new Map(Object.entries({ from: day, to: day }));
        const answer = await TestBed.inject(PhoneCopy).answer({ path: '/appointments', query });
        return answer !== undefined;
      };
      return [await has('2026-12-30'), await has('2027-01-02'), await has('2027-01-03')];
    }

    it('also when it was under way at midnight', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(ASKED);
      await start();
      const request = await nextRequest('GET', COPY_ADDRESS);
      vi.spyOn(Date, 'now').mockReturnValue(READ);
      request.flush({ ...COPY, appointments: [] }, { headers: MADE });
      await eventually(() => {
        expect(filesOf('person')).toHaveLength(1);
      });

      expect(await daysOf()).toEqual([true, true, false]);
    });

    it('also when the server has answered something else before the phone could write it', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(ASKED - HOUR);
      await withCopy({ ...COPY, appointments: [] }, '"zero"');
      TestBed.resetTestingModule();
      vi.spyOn(Date, 'now').mockReturnValue(ASKED);
      let goOn: (() => void) | undefined;
      phone.beforeWriting = async (path) => {
        if (path.includes('/person.') && goOn === undefined) {
          // The phone notes what time it is, and takes long.
          await new Promise<void>((resolve) => (goOn = resolve));
        }
      };
      await start();
      const request = await nextRequest('GET', COPY_ADDRESS);
      await eventually(() => {
        expect(goOn).toBeDefined();
      });
      request.flush({ ...COPY, appointments: [] }, { headers: MADE });
      vi.spyOn(Date, 'now').mockReturnValue(READ);
      const vehicles = listVehicles();
      (await nextRequest('GET', '/api/v1/vehicles')).flush(
        { items: [], totalItems: 0 },
        { headers: { Date: new Date(READ).toUTCString() } },
      );
      await vehicles;
      goOn?.();
      await eventually(() => {
        expect(filesOf('copy').join()).toMatch(/copy\.2$/);
      });

      expect(await daysOf()).toEqual([true, true, false]);
    });
  });

  it.each([true, false])('says whether everything is in it: %s', async (complete) => {
    await withCopy({ ...COPY, complete });
    expect(TestBed.inject(OFFLINE_COPY)?.complete()).toBe(complete);

    // The app is opened again, without a signal.
    TestBed.resetTestingModule();
    phone.keep('lock.user-ioana', 'off');
    await openPhoneApp();
    await eventually(() => {
      expect(TestBed.inject(OFFLINE_COPY)?.complete()).toBe(complete);
    });
  });

  it('is asked for as a whole when an older app has left one without appointments', async () => {
    await withCopy();
    const { Folders } = await import('./folders');
    const folder = await TestBed.inject(Folders).of('user-ioana');
    await folder.write('copy', new Blob([JSON.stringify(COPY)]));
    TestBed.resetTestingModule();
    await start();

    const { request } = await nextRequest('GET', COPY_ADDRESS);
    expect(request.headers.has('If-None-Match')).toBe(false);
  });

  it('is not used when the server has an answer, whatever that is', async () => {
    await withCopy();
    const vehicles = listVehicles().catch((error: unknown) => toProblem(error).code);
    refuse(await nextRequest('GET', '/api/v1/vehicles'), 403, 'FORBIDDEN');

    expect(await vehicles).toBe('FORBIDDEN');
    expect(asOf()).toBeUndefined();
  });

  it('is asked for with what is there, and stays when nothing is new', async () => {
    await withCopy();
    TestBed.resetTestingModule();
    await start();
    const request = await nextRequest('GET', COPY_ADDRESS);
    expect(request.request.headers.get('If-None-Match')).toBe('"one"');
    vi.spyOn(Date, 'now').mockReturnValue(NOW + HOUR);
    request.flush(null, { status: 304, statusText: 'Not Modified' });
    await eventually(async () => {
      const vehicles = listVehicles();
      await noSignal();
      expect(await vehicles).toMatchObject({ totalItems: 1 });
      expect(asOf()).toBe(NOW + HOUR);
    });
  });

  it('is replaced as a whole, so that whoever was erased is in no file any more', async () => {
    await withCopy();
    TestBed.resetTestingModule();
    await withCopy({ ...COPY, vehicles: [], serviceRecords: [] }, '"two"');

    await eventually(() => {
      expect(filesOf('copy')).toEqual(['LIBRARY_NO_CLOUD/people/user-ioana/copy.2']);
    });
    const vehicles = listVehicles();
    await noSignal();
    expect(await vehicles).toMatchObject({ totalItems: 0 });
  });

  it('stays when the server has no time for a new one', async () => {
    await withCopy();
    TestBed.resetTestingModule();
    await start();
    refuse(await nextRequest('GET', COPY_ADDRESS), 429, 'RATE_LIMITED');
    const vehicles = listVehicles();
    await noSignal();

    expect(await vehicles).toMatchObject({ totalItems: 1 });
  });

  describe('at a start without a signal', () => {
    async function remembered(now: number) {
      await withCopy();
      TestBed.resetTestingModule();
      vi.spyOn(Date, 'now').mockReturnValue(now);
      await openPhoneApp();
      return TestBed.inject(SessionKeeper).remembered();
    }

    it('knows who was signed in', async () => {
      expect(await remembered(NOW + 71 * HOUR)).toMatchObject({ user: currentUser() });
    });

    it('knows what the person has changed while the copy was still on its way', async () => {
      await start();
      const copy = await nextRequest('GET', COPY_ADDRESS);
      const session = TestBed.inject(Session);
      const changed = session.reloadUser();
      (await nextRequest('GET', '/api/v1/users/me')).flush({
        ...currentUser(),
        fullName: 'Ioana Nouă',
      });
      await changed;
      TestBed.tick();
      copy.flush(COPY, { headers: { ETag: '"one"' } });
      await eventually(() => {
        // First with what the copy was asked for, then with the change.
        expect(filesOf('person').join()).toMatch(/person\.2$/);
      });

      TestBed.resetTestingModule();
      await openPhoneApp();
      expect(await TestBed.inject(SessionKeeper).remembered()).toMatchObject({
        user: { fullName: 'Ioana Nouă' },
      });
    });

    it.each([
      ['after three days', NOW + 73 * HOUR],
      ['when the clock was moved back by a year', NOW - 365 * 24 * HOUR],
    ])('knows nobody %s, and the copy is gone', async (_when, now) => {
      expect(await remembered(now)).toBeUndefined();
      await eventually(() => {
        expect([...filesOf('copy'), ...filesOf('person')]).toEqual([]);
      });
    });

    it('knows nobody when the clock is moved back again and again', async () => {
      await withCopy();
      const openAt = async (now: number) => {
        TestBed.resetTestingModule();
        vi.spyOn(Date, 'now').mockReturnValue(now);
        await openPhoneApp();
        return TestBed.inject(SessionKeeper).remembered();
      };
      expect(await openAt(NOW + 71 * HOUR)).toBeDefined();
      await eventually(() => {
        expect(filesOf('person').join()).not.toMatch(/person\.1$/);
      });
      // Less than an hour back is what phones do by themselves.
      expect(await openAt(NOW + 70.5 * HOUR)).toBeDefined();

      expect(await openAt(NOW + HOUR)).toBeUndefined();
      await eventually(() => {
        expect([...filesOf('copy'), ...filesOf('person')]).toEqual([]);
      });
    });

    it('goes by the clock of the server', async () => {
      await start();
      (await nextRequest('GET', COPY_ADDRESS)).flush(COPY, {
        headers: { ETag: '"one"', Date: 'Tue, 29 Dec 2026 12:00:00 GMT' },
      });
      await eventually(() => {
        expect(filesOf('person')).toHaveLength(1);
      });
      TestBed.resetTestingModule();
      await openPhoneApp();
      await TestBed.inject(SessionKeeper).remembered();
      const { PhoneClock } = await import('./phone-clock');

      expect(TestBed.inject(PhoneClock).now()).toBe(NOW - 24 * HOUR);
    });
  });

  describe('when somebody deletes their account', () => {
    const DELETION = '/api/v1/users/me/deletion';
    const REFRESH = '/api/v1/auth/mobile/refresh';
    const WAITING = 'LIBRARY_NO_CLOUD/people/user-ioana/entry-1.1';

    /** With something that was never sent. */
    async function askForDeletion() {
      await withCopy();
      phone.keep('push.user-ioana', 'off');
      phone.files.set(WAITING, { data: '', mtime: Date.now() });
      return repeat();
    }

    async function repeat() {
      const asked = firstValueFrom(
        TestBed.inject(UsersApi).deleteMe({ currentPassword: 'o parola lunga' }),
      );
      const outcome = asked.then(
        () => 'done',
        (error: unknown) => toProblem(error).code,
      );
      return { outcome, request: await nextRequest('POST', DELETION) };
    }

    const nothingIsLeft = () =>
      eventually(() => {
        expect([...phone.files.keys()].filter((path) => path.includes('/people/'))).toEqual([]);
        for (const name of ['session', 'deleting']) {
          expect(phone.kept(name), name).toBeUndefined();
        }
        for (const name of ['key', 'lock', 'push']) {
          expect(phone.kept(`${name}.user-ioana`), name).toBeUndefined();
        }
      });

    it('nothing of them stays, not even what was never sent', async () => {
      const { outcome, request } = await askForDeletion();
      request.flush(null);
      expect(await outcome).toBe('done');
      TestBed.inject(Session).endWithAccount();

      await nothingIsLeft();
    });

    it('nothing stays either when the answer got lost and the next one says that the session is over', async () => {
      const first = await askForDeletion();
      loseConnection(first.request);
      expect(await first.outcome).toBe('OFFLINE');
      expect(phone.files.has(WAITING)).toBe(true);

      const second = await repeat();
      refuse(second.request, 401, 'UNAUTHENTICATED');
      refuse(await nextRequest('POST', REFRESH), 401, 'SESSION_ENDED');
      await nothingIsLeft();
    });

    it('nothing stays when the app was closed before the answer came', async () => {
      const { request } = await askForDeletion();
      expect(request.cancelled).toBe(false);
      TestBed.resetTestingModule();
      await openPhoneApp();
      refuse(await nextRequest('POST', REFRESH), 401, 'SESSION_ENDED');

      await nothingIsLeft();
    });

    it('everything stays when it came to nothing, and the session ends weeks later', async () => {
      const { outcome, request } = await askForDeletion();
      loseConnection(request);
      expect(await outcome).toBe('OFFLINE');
      expect(phone.kept('deleting')).toBe('user-ioana');

      // The account is still there, or nobody could go on with it.
      const session = TestBed.inject(Session);
      const renewed = session.renew(session.accessToken);
      (await nextRequest('POST', REFRESH)).flush({
        ...phoneSession('refresh-3'),
        accessToken: 'token-2',
      });
      await renewed;
      session.end();
      await eventually(() => {
        expect(phone.kept('session')).toBeUndefined();
      });
      expect(phone.kept('deleting')).toBeUndefined();
      expect(phone.files.has(WAITING)).toBe(true);
    });

    it('nothing stays when the session was only renewed on the way', async () => {
      const { request } = await askForDeletion();
      refuse(request, 401, 'UNAUTHENTICATED');
      (await nextRequest('POST', REFRESH)).flush({
        ...phoneSession('refresh-3'),
        accessToken: 'token-2',
      });
      loseConnection(await nextRequest('POST', DELETION));
      TestBed.inject(Session).end();

      await nothingIsLeft();
    });

    it('everything stays when the server has refused', async () => {
      const { outcome, request } = await askForDeletion();
      refuse(request, 409, 'LAST_OWNER');
      expect(await outcome).toBe('LAST_OWNER');
      expect(phone.kept('deleting')).toBeUndefined();

      // Later the session ends for another reason.
      TestBed.inject(Session).end();
      await eventually(() => {
        expect(phone.kept('session')).toBeUndefined();
        expect(filesOf('copy')).toEqual([]);
      });
      expect(phone.files.has(WAITING)).toBe(true);
    });
  });

  it.each(['copy', 'person'])(
    'is gone when the session ends while its file "%s" is being written',
    async (name) => {
      await start();
      let goOn: (() => void) | undefined;
      phone.beforeWriting = async (path) => {
        if (path.includes(`/${name}.`)) {
          TestBed.inject(Session).end();
          await new Promise<void>((resolve) => (goOn = resolve));
        }
      };
      (await nextRequest('GET', COPY_ADDRESS)).flush(COPY, { headers: { ETag: '"one"' } });
      await eventually(() => {
        expect(goOn).toBeDefined();
        expect(phone.kept('session')).toBeUndefined();
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      goOn?.();
      await new Promise((resolve) => setTimeout(resolve, 50));

      await eventually(() => {
        expect([...filesOf('copy'), ...filesOf('person')]).toEqual([]);
      });
      expect(phone.kept('key.user-ioana')).toBeDefined();
    },
  );

  it('is fetched for the next person, although that for the last one was still under way', async () => {
    await start();
    const { request } = await nextRequest('GET', COPY_ADDRESS);
    expect(request.headers.get('Authorization')).toBe('Bearer token-1');
    const session = TestBed.inject(Session);
    await session.signOut();
    (await nextRequest('POST', '/api/v1/auth/mobile/logout')).flush(null);

    const signingIn = session.signIn({ email: 'dan@atelier-nord.test', password: 'alta parola' });
    const dan = { ...currentUser('MECHANIC'), id: 'user-dan' };
    (await nextRequest('POST', '/api/v1/auth/mobile/login')).flush({
      ...phoneSession('refresh-dan'),
      accessToken: 'token-dan',
      user: dan,
    });
    await signingIn;
    const next = await nextRequest('GET', COPY_ADDRESS);
    expect(next.request.headers.get('Authorization')).toBe('Bearer token-dan');
    next.flush(COPY, { headers: { ETag: '"two"' } });
    await eventually(() => {
      expect(filesOf('person').join()).toContain('/user-dan/');
    });
  });

  it('is deleted with its key when the person signs out', async () => {
    await withCopy();
    await TestBed.inject(Session).signOut();

    expect(phone.vault.has('capacitor-storage_key.user-ioana')).toBe(false);
    expect([...phone.files.keys()]).toEqual(['LIBRARY_NO_CLOUD/installed']);
  });

  it('is deleted when the server has ended the session, but not the key of what waits', async () => {
    await withCopy();
    TestBed.inject(Session).end();

    await eventually(() => {
      expect([...filesOf('copy'), ...filesOf('person')]).toEqual([]);
    });
    expect(phone.vault.has('capacitor-storage_key.user-ioana')).toBe(true);
  });
});
