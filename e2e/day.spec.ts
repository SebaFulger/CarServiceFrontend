import { randomInt, randomUUID } from 'node:crypto';
import { APIRequestContext, BrowserContext, Locator, Page } from '@playwright/test';
import { expectAccessible } from './support/accessibility';
import { Mailbox } from './support/mailbox';
import { isPdf, textOfPdf } from './support/pdf';
import { takePhoto } from './support/photos';
import { MAILBOX } from './support/stack';
import { contentOf, open, openFromMenu } from './support/steps';
import { expect, test } from './support/test';

// Two days side by side, and every page is looked at in both themes.
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });

/** Everything that this shop writes down, and that nobody of another shop may ever receive. */
interface Secrets {
  readonly shopName: string;
  readonly owner: string;
  readonly ownerEmail: string;
  readonly mechanic: string;
  readonly mechanicEmail: string;
  readonly plate: string;
  readonly vin: string;
  readonly seller: string;
  readonly sellerPhone: string;
  readonly buyer: string;
  readonly template: string;
  readonly work: string;
}

function inventSecrets(owner: string): Secrets {
  const id = randomUUID().slice(0, 8);
  return {
    shopName: `Atelier ${id}`,
    owner,
    ownerEmail: `patron-${id}@example.test`,
    mechanic: `Mihai Îngeraș ${id}`,
    mechanicEmail: `mecanic-${id}@example.test`,
    plate: `CJ${randomInt(1000, 9999)}QA`,
    vin: `UU1KSD0A6${randomInt(10_000_000, 99_999_999)}`,
    seller: `Zefira Țurcanu ${id}`,
    sellerPhone: `07${randomInt(10_000_000, 99_999_999)}`,
    buyer: `Dan Cumpărătorul ${id}`,
    template: `Revizie ${id}`,
    work: `Ulei, filtru și lămuriri ${id}`,
  };
}

const textOf = (content: Buffer) => (isPdf(content) ? textOfPdf(content) : content.toString());
/** Phones and plates are written with spaces in some places, and a PDF breaks a line anywhere. */
const withoutSpaces = (text: string) => text.replace(/\s/g, '');

/** Everything that the server sends to the devices of one shop, as text. */
class Received {
  private readonly answers: Promise<string>[] = [];

  listenTo(context: BrowserContext): void {
    context.on('response', (response) => {
      const body = response.body().then(
        textOf,
        // A redirect, or a page that was left before the answer was complete.
        () => '',
      );
      this.answers.push(body.then((text) => `${response.url()}\n${text}`));
    });
  }

  add(content: Buffer): void {
    this.answers.push(Promise.resolve(textOf(content)));
  }

  async all(): Promise<string> {
    return (await Promise.all(this.answers)).join('\n');
  }
}

interface Day {
  readonly locale: 'ro-RO' | 'en-GB';
  readonly secrets: Secrets;
  readonly owner: Page;
  readonly mechanic: Page;
  /** The customer, with the link and without an account. Each visit is in a browser that knows nothing yet. */
  readonly visit: (address: string, look: (stranger: Page) => Promise<void>) => Promise<void>;
  readonly mailbox: Mailbox;
  readonly received: Received;
}

/**
 * The day of a shop from its first minute, the way the specification tells it. Only what is behind a click is done with
 * one: nothing is prepared through the API.
 */
async function liveADay(day: Day): Promise<void> {
  const { locale, secrets, owner, mechanic, visit, mailbox, received } = day;
  const say = (romanian: string, english: string) => (locale === 'ro-RO' ? romanian : english);
  const button = (page: Page, romanian: string, english: string) =>
    page.getByRole('button', { name: say(romanian, english), exact: true });
  const link = (page: Page, romanian: string, english: string) =>
    page.getByRole('link', { name: say(romanian, english), exact: true });
  const box = (place: Page | Locator, romanian: string, english: string) =>
    place.getByRole('textbox', { name: say(romanian, english) });
  const heading = (page: Page, romanian: string, english: string) =>
    page.getByRole('heading', { name: say(romanian, english), exact: true });
  const download = async (page: Page, romanian: string, english: string): Promise<string> => {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      button(page, romanian, english).click(),
    ]);
    const content = await contentOf(file);
    received.add(content);
    return textOf(content);
  };
  const enter = async (page: Page, email: string, password: string) => {
    await box(page, 'Email', 'Email').fill(email);
    await page.getByLabel(say('Parolă', 'Password'), { exact: true }).fill(password);
    await button(page, 'Intră în cont', 'Sign in').click();
    await expect(page).toHaveURL('/today');
  };

  // Morning: the shop registers.
  const password = randomUUID();
  await owner.goto('/');
  await expectAccessible(owner);
  await link(owner, 'Creează cont pentru service', 'Create an account for your shop').click();
  await box(owner, 'Email', 'Email').fill(secrets.ownerEmail);
  await expectAccessible(owner);
  await button(owner, 'Trimite linkul', 'Send the link').click();
  await expect(heading(owner, 'Uită-te în email', 'Check your email')).toBeVisible();
  await expectAccessible(owner);
  await owner.goto(await mailbox.nextLinkTo(secrets.ownerEmail));
  await button(owner, 'Continuă', 'Continue').click();
  await box(owner, 'Numele service-ului', 'Shop name').fill(secrets.shopName);
  await box(owner, 'Numele tău', 'Your name').fill(secrets.owner);
  await owner.getByLabel(say('Parolă', 'Password'), { exact: true }).fill(password);
  await expectAccessible(owner);
  await button(owner, 'Creează contul', 'Create account').click();
  await enter(owner, secrets.ownerEmail, password);
  await expect(heading(owner, 'De aici începi', 'Start here')).toBeVisible();
  await expectAccessible(owner);

  // A mechanic joins, on another device.
  await openFromMenu(owner, say('Echipă', 'Team'), say('Cont', 'Account'));
  await link(owner, 'Invită un coleg', 'Invite a colleague').click();
  await box(owner, 'Email', 'Email').fill(secrets.mechanicEmail);
  await owner.getByRole('radio', { name: say('Mecanic', 'Mechanic') }).check();
  await expectAccessible(owner);
  await button(owner, 'Trimite invitația', 'Send invitation').click();
  await expect(owner.getByRole('main')).toContainText(secrets.mechanicEmail);
  await expectAccessible(owner);
  await mechanic.goto(await mailbox.nextLinkTo(secrets.mechanicEmail));
  await button(mechanic, 'Vezi invitația', 'See the invitation').click();
  await expect(mechanic.getByRole('heading', { level: 1 })).toContainText(secrets.shopName);
  await box(mechanic, 'Numele tău', 'Your name').fill(secrets.mechanic);
  const secondPassword = randomUUID();
  await mechanic.getByLabel(say('Parolă', 'Password'), { exact: true }).fill(secondPassword);
  await expectAccessible(mechanic);
  await button(mechanic, 'Creează contul', 'Create account').click();
  await enter(mechanic, secrets.mechanicEmail, secondPassword);

  // The owner writes down what they do every day, with prices.
  await open(owner, '/job-templates');
  await expect(heading(owner, 'Nicio lucrare obișnuită încă', 'No usual jobs yet')).toBeVisible();
  await expectAccessible(owner);
  await link(owner, 'Lucrare obișnuită nouă', 'New usual job').click();
  await box(owner, 'Nume', 'Name').fill(secrets.template);
  await box(owner, 'Ce s-a lucrat', 'Work done').fill(secrets.work);
  for (const [romanian, english, line] of [
    ['Adaugă manoperă', 'Add labour', ['Manoperă', '1.5', '120']],
    ['Adaugă piesă', 'Add part', ['Ulei 5W30', '4.3', '48.90']],
  ] as const) {
    await button(owner, romanian, english).click();
    const row = owner.getByRole('group', { name: say('Rândul', 'Line') }).last();
    await box(row, 'Descriere', 'Description').fill(line[0]);
    await box(row, 'Cantitate', 'Quantity').fill(line[1]);
    await box(row, 'Preț unitar', 'Unit price').fill(line[2]);
  }
  await expectAccessible(owner);
  await button(owner, 'Salvează lucrarea obișnuită', 'Save usual job').click();
  await expect(owner.getByRole('main')).toContainText(secrets.template);

  // A car comes in, with a customer whom nobody knows yet.
  await link(mechanic, 'Adaugă prima mașină', 'Add the first vehicle').click();
  await box(mechanic, 'Număr de înmatriculare', 'Number plate').fill(secrets.plate);
  await box(mechanic, 'Marcă', 'Make').fill('Dacia');
  await box(mechanic, 'Model', 'Model').fill('Logan');
  await mechanic.getByRole('combobox', { name: say('Client', 'Customer') }).fill(secrets.seller);
  await mechanic.getByRole('option', { name: secrets.seller }).click();
  await box(mechanic, 'Telefon', 'Phone').fill(secrets.sellerPhone);
  // On a phone the rest of the form is behind a line that opens it.
  const more = mechanic.getByText(
    say('Kilometraj, VIN, ITP și altele', 'Mileage, VIN, inspection and more'),
  );
  if (await more.isVisible()) {
    await more.click();
  }
  await mechanic.getByRole('textbox', { name: /^VIN/ }).fill(secrets.vin);
  await expectAccessible(mechanic);
  await button(mechanic, 'Salvează mașina', 'Save vehicle').click();
  await expect(mechanic.getByRole('heading', { name: 'Dacia Logan' })).toBeVisible();
  const car = new URL(mechanic.url()).pathname;
  await expectAccessible(mechanic);

  // The usual job, with another price for the oil. 4.3 times 52.15 is 224.245.
  await link(mechanic, 'Lucrare nouă', 'New work order').click();
  await button(mechanic, 'Adaugă o lucrare obișnuită', 'Add a usual job').click();
  await mechanic.getByRole('button', { name: secrets.template }).click();
  const lines = mechanic.getByRole('group', { name: say('Rândul', 'Line') });
  await expect(lines).toHaveCount(2);
  await box(lines.last(), 'Preț unitar', 'Unit price').fill('52.15');
  await box(mechanic, 'Kilometraj', 'Mileage').fill('84200');
  await mechanic.getByRole('radio', { name: say('În lucru', 'In progress') }).check();
  await expectAccessible(mechanic);
  await button(mechanic, 'Salvează lucrarea', 'Save work order').click();
  await expect(heading(mechanic, 'Lucrare', 'Work order')).toBeVisible();
  const job = new URL(mechanic.url()).pathname;
  await expect(mechanic.getByRole('main')).toContainText(say('404,25', '404.25'));
  const [chooser] = await Promise.all([
    mechanic.waitForEvent('filechooser'),
    button(mechanic, 'Alege fișiere', 'Choose files').click(),
  ]);
  await chooser.setFiles(await takePhoto(mechanic, 1));
  await expect(mechanic.getByRole('img', { name: say('Poza 1', 'Photo 1') })).toBeVisible();
  await expectAccessible(mechanic);

  // Until it is done, a customer sees nothing of it.
  await open(owner, car);
  const makeLink = async () => {
    await button(owner, 'Fă un link', 'Make a link').click();
    return box(owner, 'Linkul pentru client', 'Link for the customer').inputValue();
  };
  const shared = await makeLink();
  await expectAccessible(owner);
  await visit(shared, async (stranger) => {
    await expect(
      heading(stranger, 'Ce s-a lucrat la mașină', 'Work done on the vehicle'),
    ).toBeVisible();
    await expect(stranger.locator('body')).not.toContainText(secrets.work);
    await expectAccessible(stranger);
  });

  await open(mechanic, `${job}/edit`);
  await mechanic.getByRole('radio', { name: say('Gata', 'Done') }).check();
  await expectAccessible(mechanic);
  await button(mechanic, 'Salvează lucrarea', 'Save work order').click();
  await expect(heading(mechanic, 'Lucrare', 'Work order')).toBeVisible();
  const report = withoutSpaces(await download(mechanic, 'Descarcă PDF', 'Download PDF'));
  for (const written of [secrets.shopName, secrets.plate, secrets.seller, secrets.work]) {
    expect(report).toContain(withoutSpaces(written));
  }

  await received.all();
  await mechanic.context().close();
  await visit(shared, async (stranger) => {
    const page = stranger.locator('body');
    await expect(page).toContainText(secrets.work);
    await expect(page).toContainText(say('404,25', '404.25'));
    for (const secret of [secrets.seller, secrets.sellerPhone.slice(1), secrets.owner]) {
      await expect(page).not.toContainText(secret);
    }
    await expectAccessible(stranger);
    const history = withoutSpaces(await download(stranger, 'Descarcă PDF', 'Download PDF'));
    expect(history).toContain(withoutSpaces(secrets.work));
    for (const secret of [secrets.seller, secrets.sellerPhone, secrets.owner, secrets.mechanic]) {
      expect(history).not.toContain(withoutSpaces(secret));
    }
  });

  // The car is sold, and its past stays with the one who paid for it.
  await owner.reload();
  const seller = await owner.getByRole('link', { name: secrets.seller }).getAttribute('href');
  await link(owner, 'Mașina are alt proprietar', 'The vehicle has another owner').click();
  await owner
    .getByRole('radio', { name: say('Mașina a fost vândută', 'The vehicle was sold') })
    .check();
  await owner.getByRole('main').getByRole('combobox').fill(secrets.buyer);
  await owner.getByRole('option', { name: secrets.buyer }).click();
  await expectAccessible(owner);
  await button(owner, 'Schimbă proprietarul', 'Change the owner').click();
  const buyerLink = owner.getByRole('link', { name: secrets.buyer });
  await expect(buyerLink).toBeVisible();
  const buyer = await buyerLink.getAttribute('href');
  // Whoever has sold the car does not go on reading its history. The new owner gets a link of their own.
  const expectDead = async (stranger: Page) => {
    await expect(
      heading(stranger, 'Linkul nu mai este bun', 'This link no longer works'),
    ).toBeVisible();
    await expectAccessible(stranger);
  };
  await visit(shared, expectDead);
  const sharedAgain = await makeLink();
  await open(owner, job);
  await expect(owner.getByRole('link', { name: secrets.seller })).toBeVisible();

  // Evening: the owner takes the data home.
  await open(owner, '/exports');
  await expectAccessible(owner);
  const customers = await download(owner, 'Descarcă clienții', 'Download customers');
  expect(customers).toContain(secrets.seller);
  expect(customers).toContain(secrets.buyer);
  expect(await download(owner, 'Descarcă mașinile', 'Download vehicles')).toContain(secrets.vin);
  expect(await download(owner, 'Descarcă lucrările', 'Download work')).toContain(
    say('404,25', '404.25'),
  );

  // The seller wants their data, and then to be forgotten. The car belongs to someone else by now, so it stays.
  await open(owner, String(seller));
  await expect(owner.getByRole('heading', { name: secrets.seller })).toBeVisible();
  await expectAccessible(owner);
  expect(
    await download(owner, 'Descarcă datele clientului', 'Download the customer’s data'),
  ).toContain(secrets.sellerPhone);
  const erase = async (name: string) => {
    await link(owner, 'Șterge definitiv clientul', 'Erase the customer for good').click();
    await box(owner, 'Scrie numele clientului', 'Type the customer’s name').fill(name);
    await owner.getByLabel(say('Parola actuală', 'Current password')).fill(password);
    await expectAccessible(owner);
    await button(owner, 'Șterge definitiv', 'Erase for good').click();
    await expect(heading(owner, 'Clienți', 'Customers')).toBeVisible();
    await expect(owner.getByRole('main')).not.toContainText(name);
  };
  await erase(secrets.seller);
  await expect(owner.getByRole('main')).toContainText(secrets.buyer);
  await open(owner, job);
  await expect(owner.getByRole('main')).toContainText(secrets.work);
  await expect(owner.getByRole('main')).not.toContainText(secrets.seller);
  await expect(owner.getByRole('img', { name: say('Poza 1', 'Photo 1') })).toBeVisible();
  await visit(sharedAgain, async (stranger) => {
    await expect(stranger.locator('body')).toContainText(secrets.work);
  });

  // With the one who has the car, everything about it goes, also for who still has the link.
  await open(owner, String(buyer));
  await erase(secrets.buyer);
  await expect(heading(owner, 'Niciun client încă', 'No customers yet')).toBeVisible();
  await open(owner, car);
  await expect(owner.getByRole('alert')).toContainText(
    say('Mașina nu există sau a fost ștearsă.', 'This vehicle does not exist or has been deleted.'),
  );
  await expectAccessible(owner);
  await visit(sharedAgain, expectDead);
  await open(owner, '/audit-log');
  await expect(owner.getByRole('main')).toContainText(secrets.owner);
  await expectAccessible(owner);
  for (const forgotten of [secrets.seller, secrets.buyer, secrets.plate, secrets.vin]) {
    await expect(owner.getByRole('main')).not.toContainText(forgotten);
  }
}

async function emailsTo(request: APIRequestContext, addresses: readonly string[]): Promise<string> {
  const texts = [];
  for (const address of addresses) {
    const found = await request.get(`${MAILBOX}/api/v1/search`, {
      params: { query: `to:"${address}"` },
    });
    const { messages } = (await found.json()) as { messages: { ID: string }[] };
    expect(messages.length, `Emails to ${address}`).toBeGreaterThan(0);
    for (const { ID } of messages) {
      texts.push(await (await request.get(`${MAILBOX}/api/v1/message/${ID}`)).text());
    }
  }
  return texts.join('\n');
}

test('a full day in two shops at once, and neither receives anything of the other', async ({
  browser,
  request,
}) => {
  // nginx takes 100 connections from one address, and here that is the address of all tests. Without HTTPS a browser
  // opens six, so each one is closed as soon as nobody needs it.
  const begin = async (locale: Day['locale'], owner: string): Promise<Day> => {
    const received = new Received();
    const device = async () => {
      const context = await browser.newContext({ locale });
      received.listenTo(context);
      return context.newPage();
    };
    return {
      locale,
      secrets: inventSecrets(owner),
      owner: await device(),
      mechanic: await device(),
      visit: async (address, look) => {
        const stranger = await device();
        await stranger.goto(address);
        await look(stranger);
        await received.all();
        await stranger.context().close();
      },
      mailbox: new Mailbox(request),
      received,
    };
  };
  const first = await begin('ro-RO', 'Ana Țurcanu-Întâia');
  const second = await begin('en-GB', 'Vlad Câmpean-Vecinul');
  await Promise.all([liveADay(first), liveADay(second)]);

  for (const [day, neighbour] of [
    [first, second],
    [second, first],
  ]) {
    const { secrets } = day;
    const emails = await emailsTo(request, [secrets.ownerEmail, secrets.mechanicEmail]);
    // An email stays where it is, so it cannot say who was erased.
    for (const forgotten of [secrets.seller, secrets.buyer, secrets.plate]) {
      expect(emails).not.toContain(forgotten);
    }
    const all = withoutSpaces((await day.received.all()) + emails);
    // Without these the search below would find nothing because there is nothing.
    expect(all).toContain(withoutSpaces(secrets.seller));
    expect(all).toContain(withoutSpaces(secrets.shopName));
    const strange = Object.values(neighbour.secrets as unknown as Record<string, string>);
    expect(
      strange.filter((secret) => all.includes(withoutSpaces(secret))),
      `What the shop of ${secrets.owner} received of its neighbour`,
    ).toEqual([]);
  }
  await Promise.all([first, second].map(({ owner }) => owner.context().close()));
});
