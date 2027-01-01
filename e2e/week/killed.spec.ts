import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { Clock, startApi } from '../support/clock';
import { askDatabase, containerOf, docker } from '../support/containers';
import { Mailbox } from '../support/mailbox';
import { Records } from '../support/records';
import { expect, openShop, test } from '../support/test';

const SHOPS = 5;
/** In one day, as many as a new shop may send (ADR 0024). */
const CARS = 30;
const KILLS = 10;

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
  // At ten they leave. Each time the API dies some milliseconds after another few are on their way.
  const clock = await Clock.startingAt('2027-03-01', '10:00');
  for (let kill = 1; kill <= KILLS; kill++) {
    const enough = Math.min(everybody.length - 1, (everybody.length / (KILLS + 1)) * kill);
    await expect
      .poll(async () => (await inStates('SENT', 'UNKNOWN')).length, {
        ...{ intervals: [20], timeout: 120_000 },
      })
      .toBeGreaterThanOrEqual(Math.floor(enough));
    await setTimeout(Math.random() * 100);
    await docker('kill', api);
    await startApi();
  }
  await expect
    .poll(async () => (await inStates('SENT', 'UNKNOWN')).length, { timeout: 120_000 })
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
  expect(sent.length + unknown.length).toBe(everybody.length);
  expect([...arrived].filter(([, count]) => count > 1)).toEqual([]);
  expect(sent.filter((address) => arrived.get(address) !== 1)).toEqual([]);
  // One at a time is on its way, so each time at most one can be lost.
  expect(unknown.length).toBeLessThanOrEqual(KILLS);
  test.info().annotations.push({
    type: 'result',
    description: `${everybody.length} due, ${sent.length} sent, ${unknown.length} unknown, of which ${
      unknown.filter((address) => arrived.get(address) === 1).length
    } had arrived, ${KILLS} kills`,
  });
  process.stdout.write(`${test.info().annotations.at(-1)?.description}\n`);

  for (const { records, people } of shops) {
    const answer = await records().send('GET', '/reminders?told=false&size=100');
    const { totalItems } = (await answer.json()) as { totalItems: number };
    expect(totalItems).toBe(people.filter((address) => unknown.includes(address)).length);
  }
});
