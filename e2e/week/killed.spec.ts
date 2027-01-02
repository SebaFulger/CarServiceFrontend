import { randomUUID } from 'node:crypto';
import { Clock, startApi } from '../support/clock';
import { askDatabase, containerOf, docker } from '../support/containers';
import { Mailbox } from '../support/mailbox';
import { Records } from '../support/records';
import { expect, openShop, test } from '../support/test';

const SHOPS = 10;
/** In one day, as many as a new shop may send (ADR 0024). */
const CARS = 30;
const KILLS = 10;
/** Together with the kills this leaves a third of them for afterwards, so no kill can come too late. */
const SENT_BEFORE_EACH = 20;

test.setTimeout(900_000);

test('a reminder comes once at most, however often the API dies, and who got none is on the list to call', async ({
  request,
}) => {
  await Clock.startingAt('2027-03-01', '09:00');
  const mailbox = new Mailbox(request);
  const shops: { readonly records: () => Records; readonly people: string[] }[] = [];
  for (let number = 0; number < SHOPS; number++) {
    const { name, owner } = await openShop(request, mailbox, 'Ana Pop');
    const records = new Records(request, owner);
    const { version } = (await (await records.send('GET', '/shop')).json()) as { version: number };
    await records.send('PUT', '/shop', {
      ...{ name, phone: '0264 555 018', currency: 'RON', language: 'RO', version },
    });
    const settings = (await (await records.send('GET', '/shop/settings')).json()) as {
      version: number;
      openingHours: object[];
    };
    await records.send('PUT', '/shop/settings', {
      ...{ version: settings.version, openingHours: settings.openingHours },
      notices: ['INSPECTION'],
    });
    const people: string[] = [];
    for (let car = 0; car < CARS; car++) {
      const email = `${randomUUID()}@example.test`;
      const consents = { emailConsent: true, smsConsent: false, marketingConsent: false };
      const customerId = await records.add('customers', { name: 'Ion Pop', email, ...consents });
      await records.add('vehicles', {
        ...{ licensePlate: `CJ${10 + car}ITP`, brand: 'Dacia', model: 'Logan', customerId },
        inspectionExpiresOn: '2027-03-31',
      });
      people.push(email);
    }
    shops.push({ records: () => new Records(request, owner), people });
  }
  const everybody = shops.flatMap(({ people }) => people);
  const inStates = async (...states: string[]) => {
    const addresses = everybody.map((address) => `'${address}'`).join();
    const wanted = states.map((state) => `'${state}'`).join();
    const found = await askDatabase(
      `SELECT recipient FROM customer_messages WHERE recipient IN (${addresses}) AND status IN (${wanted})`,
    );
    return found.split('\n').filter((line) => line !== '');
  };
  const api = await containerOf('api');
  const gate = await containerOf('gate');
  const inGate = (command: string) => docker('exec', gate, 'sh', '-c', command);
  /** Held in turns before the mail server has heard of the message, and after it has taken it. See gate.mjs. */
  const isTaken = (kill: number) => kill % 2 === 0;
  const run = randomUUID();
  const holdNext = (kill: number) =>
    inGate(
      `echo "${run}/${kill} ${SENT_BEFORE_EACH} ${isTaken(kill) ? 'after' : 'before'}" >/tmp/plan`,
    );
  const openGate = () => inGate('rm -f /tmp/plan');

  let clock: Clock;
  try {
    await holdNext(1);
    // At ten they leave.
    clock = await Clock.startingAt('2027-03-01', '10:00');
    for (let kill = 1; kill <= KILLS; kill++) {
      await expect
        .poll(() => inGate('cat /tmp/held 2>/dev/null || true'), { timeout: 60_000 })
        .toBe(`${run}/${kill}`);
      await docker('kill', api);
      // One at a time is on its way, so each time it is one that nobody can know about.
      expect(await inStates('SENT')).toHaveLength(kill * SENT_BEFORE_EACH);
      expect(await inStates('UNKNOWN')).toHaveLength(kill);
      await (kill < KILLS ? holdNext(kill + 1) : openGate());
      await startApi();
    }
  } finally {
    // The next test needs its messages.
    await openGate();
  }
  await expect
    .poll(async () => (await inStates('SENT', 'UNKNOWN')).length, { timeout: 60_000 })
    .toBe(everybody.length);
  // The next day nothing is made up for either.
  await clock.moveTo('2027-03-02', '10:05');
  await clock.letTheJobsRun();

  const arrived = new Map<string, number>();
  for (const address of everybody) {
    arrived.set(address, (await mailbox.allTo(address)).length);
  }
  const sent = await inStates('SENT');
  const unknown = await inStates('UNKNOWN');
  const twice = [...arrived.values()].filter((count) => count > 1).length;
  process.stdout.write(
    `${everybody.length} due, ${KILLS} kills, ${sent.length} sent, ${unknown.length} unknown, ${twice} came twice\n`,
  );
  expect(sent.length + unknown.length).toBe(everybody.length);
  expect(twice).toBe(0);
  expect(sent.filter((address) => arrived.get(address) !== 1)).toEqual([]);
  expect(unknown).toHaveLength(KILLS);
  // Nobody can tell them apart but this test: some have arrived, and the others never will.
  const taken = Array.from({ length: KILLS }, (_, index) => index + 1).filter(isTaken);
  expect(unknown.filter((address) => arrived.get(address) === 1)).toHaveLength(taken.length);

  for (const { records, people } of shops) {
    const answer = await records().send('GET', '/reminders?told=false&size=100');
    const { totalItems } = (await answer.json()) as { totalItems: number };
    expect(totalItems).toBe(people.filter((address) => unknown.includes(address)).length);
  }
});
