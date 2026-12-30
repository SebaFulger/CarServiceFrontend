import { HttpBackend, provideHttpClient } from '@angular/common/http';
import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { currentUser } from '../../testing/api';
import { FakePhone } from '../../testing/fake-phone';
import { FakeWorkServer } from '../../testing/fake-work-server';
import { RECORD } from '../../testing/records';
import { ServiceRecord } from '../core/api/models';
import { newRequestKey } from '../core/api/request-key';
import type { PhoneOutbox } from './phone-outbox';
import { Work, workOf } from './work-changes';

const phone = new FakePhone('ios');

/** Always the same days, so that a day that fails can be looked at again. */
function dice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

const FIELDS = ['mileageKm', 'description', 'warrantyNote', 'status', 'serviceDate'] as const;
type FieldName = (typeof FIELDS)[number];

/** Somebody has written this into a field, and had seen that there before. */
interface Edit {
  readonly who: string;
  readonly field: FieldName;
  readonly from: Work[FieldName];
  readonly to: Work[FieldName];
}

const DAYS = 500;

/**
 * Days on which two phones and the web app change the same job, with answers and requests that get lost. Whatever
 * happens, no job is there twice, nothing old comes back over something new, and nobody's text goes without a word
 * (ADR 0017).
 */
describe('two phones and the web app', () => {
  afterEach(() => {
    phone.reset();
  });

  async function phoneOf(id: string, server: FakeWorkServer): Promise<PhoneOutbox> {
    const [{ PhoneOutbox }, { PhoneCopy }, { PhoneClock }, { Folders }, { Vault }] =
      await Promise.all([
        import('./phone-outbox'),
        import('./phone-copy'),
        import('./phone-clock'),
        import('./folders'),
        import('./vault'),
      ]);
    const injector = createEnvironmentInjector(
      [
        provideHttpClient(),
        { provide: HttpBackend, useValue: { handle: server.answer } },
        PhoneOutbox,
        PhoneCopy,
        PhoneClock,
        Folders,
        Vault,
      ],
      TestBed.inject(EnvironmentInjector),
    );
    const outbox = injector.get(PhoneOutbox);
    await outbox.open({ ...currentUser('OWNER'), id });
    return outbox;
  }

  it(`end every one of ${DAYS} days in agreement`, async () => {
    for (let day = 1; day <= DAYS; day++) {
      await liveThrough(day);
    }
  });

  async function liveThrough(day: number): Promise<void> {
    phone.reset();
    const roll = dice(day * 7919);
    const pick = <Item>(items: readonly Item[]) => items[Math.floor(roll() * items.length)];
    const server = new FakeWorkServer();
    const { id } = server.add({ ...RECORD, warrantyNote: undefined });
    const phones = [await phoneOf('user-vlad', server), await phoneOf('user-ioana', server)];
    /** What each phone has on its screen. */
    const screens: ServiceRecord[] = phones.map(() => server.records.get(id) ?? RECORD);
    const edits: Edit[] = [];
    const overwritten: { by: string; field: FieldName; text: Work[FieldName]; knew: boolean }[] =
      [];
    let made = 0;
    let serial = 0;

    server.changed = (before, after, who) => {
      for (const field of FIELDS) {
        const [was, is] = [workOf(before)[field], workOf(after)[field]];
        if (was === is) {
          continue;
        }
        const own = edits.filter((edit) => edit.who === who && edit.field === field);
        // Nobody has written this here, so an old value has come back.
        expect(
          own.some(({ to }) => to === is),
          `day ${day}: ${who} changes ${field} to ${String(is)}`,
        ).toBe(true);
        const knew = own.some(({ from, to }) => from === was || to === was);
        overwritten.push({ by: who, field, text: was, knew });
      }
    };
    server.loses = () => roll() < 0.2;

    for (let step = 0; step < 14; step++) {
      const which = roll() < 0.5 ? 0 : 1;
      const who = ['user-vlad', 'user-ioana'][which];
      const outbox = phones[which];
      server.reachable = roll() < 0.6;
      server.sender = who;
      const what = roll();
      if (what < 0.55) {
        const field = pick(FIELDS);
        const value = valueFor(field, ++serial);
        const seen = outbox.withWaiting(screens[which]);
        edits.push({ who, field, from: workOf(seen)[field], to: value });
        const work = { ...workOf(seen), [field]: value };
        const { body } = await outbox.change(newRequestKey(), id, work, {
          before: screens[which],
          shown: seen,
        });
        // The page of the job opens after saving, with what the server has if it can be reached.
        const { version } = body as ServiceRecord;
        screens[which] =
          version > screens[which].version ? (body as ServiceRecord) : screens[which];
      } else if (what < 0.65) {
        made++;
        await outbox.create(newRequestKey(), { ...workOf(RECORD), vehicleId: 'v' }, RECORD.vehicle);
      } else if (what < 0.8) {
        // The page is opened again.
        screens[which] = server.reachable ? (server.records.get(id) ?? RECORD) : screens[which];
      } else if (what < 0.9) {
        const field = pick(FIELDS);
        const value = valueFor(field, ++serial);
        server.sender = 'browser';
        const now = workOf(server.records.get(id) ?? RECORD)[field];
        edits.push({ who: 'browser', field, from: now, to: value });
        server.changeByColleague(id, { [field]: value });
      } else {
        await outbox.sendAll();
      }
    }

    // In the evening everybody is upstairs.
    server.reachable = true;
    server.loses = () => false;
    for (const [which, outbox] of phones.entries()) {
      server.sender = ['user-vlad', 'user-ioana'][which];
      expect(await outbox.sendAll(), `day ${day}: something still waits`).toBe(true);
    }
    expect(server.records.size, `day ${day}: jobs`).toBe(1 + made);
    for (const [which, outbox] of phones.entries()) {
      const who = ['user-vlad', 'user-ioana'][which];
      const told = outbox.replaced().map(({ field, text }) => `${field}: ${text}`);
      const silent = overwritten.filter(({ by, knew }) => by === who && !knew);
      for (const { field, text } of silent) {
        const isTold =
          told.includes(`${field}: ${String(text ?? '')}`) ||
          // Told as well, but a later text took its place.
          silent.filter((other) => other.field === field).length > 1;
        expect(isTold, `day ${day}: ${who} replaced ${field} "${String(text)}"`).toBe(true);
      }
      outbox.close();
    }
  }

  function valueFor(field: FieldName, serial: number): Work[FieldName] {
    switch (field) {
      case 'mileageKm':
        return 143_000 + serial;
      case 'status':
        return serial % 2 === 0 ? 'IN_PROGRESS' : 'INVOICED';
      case 'serviceDate':
        return `2026-11-${String((serial % 28) + 1).padStart(2, '0')}`;
      default:
        return `Text ${serial}`;
    }
  }
});
