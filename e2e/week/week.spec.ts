import { randomInt, randomUUID } from 'node:crypto';
import { APIRequestContext, Browser, Page } from '@playwright/test';
import { expectAccessible } from '../support/accessibility';
import { Clock } from '../support/clock';
import { Email, Mailbox } from '../support/mailbox';
import { Received, withoutSpaces } from '../support/received';
import { Records } from '../support/records';
import { MAILBOX } from '../support/stack';
import { open, openFromMenu } from '../support/steps';
import { expect, hireMechanic, openShop, Person, Shop, test } from '../support/test';

// Three months of two shops, and every page is looked at in both themes.
test.setTimeout(900_000);
test.use({ actionTimeout: 15_000 });

const SHOP_PHONE = '0264 555 018';

interface Customer {
  readonly name: string;
  readonly phone: string;
  readonly email: string;
  readonly plate: string;
}

const letters = (count: number) =>
  Array.from({ length: count }, () => String.fromCharCode(65 + randomInt(26))).join('');

/** What makes the name unique has no digits, because those do not get into a message (ADR 0024). */
const unique = (name: string) => `${name} ${letters(1)}${letters(6).toLowerCase()}`;

function invent(name: string): Customer {
  const digits = String(randomInt(1e7, 1e8));
  return {
    name: unique(name),
    phone: `07${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`,
    email: `${randomUUID()}@example.test`,
    plate: `CJ${randomInt(10, 99)}${letters(3).replace(/[IOQ]/g, 'A')}`,
  };
}

/** One shop with its people, and what they do. */
class Garage {
  readonly radu = invent('Radu Țurcanu');
  readonly dan = invent('Dan Șerban');
  readonly ioana = invent('Ioana Pîrvu');
  readonly note = unique('Zgomot la frână');
  readonly received = new Received();
  private readonly emails = new Map<string, number>();

  private constructor(
    readonly language: 'RO' | 'EN',
    readonly shop: Shop,
    readonly colleague: Person,
    readonly owner: Page,
    readonly mechanic: Page,
    private readonly browser: Browser,
    private readonly request: APIRequestContext,
    private readonly mailbox: Mailbox,
    private readonly clock: Clock,
  ) {}

  static async open(
    language: 'RO' | 'EN',
    clock: Clock,
    browser: Browser,
    request: APIRequestContext,
  ): Promise<Garage> {
    const mailbox = new Mailbox(request);
    const shop = await openShop(request, mailbox, unique('Ana Întâia'), {
      name: unique('Atelier'),
      language,
    });
    const records = new Records(request, shop.owner);
    const colleague = await hireMechanic(request, mailbox, records, unique('Mihai Îngeraș'));
    const locale = language === 'RO' ? 'ro-RO' : 'en-GB';
    const device = async () => (await browser.newContext({ locale })).newPage();
    const [owner, mechanic] = [await device(), await device()];
    const garage = new Garage(
      ...([language, shop, colleague, owner, mechanic] as const),
      ...([browser, request, mailbox, clock] as const),
    );
    for (const page of [owner, mechanic]) {
      garage.received.listenTo(page.context());
      await clock.follow(page.context());
    }
    return garage;
  }

  say(romanian: string, english: string): string {
    return this.language === 'RO' ? romanian : english;
  }

  /** A new one each time, because a session ends after 15 minutes and the next step may be weeks later. */
  get records(): Records {
    return new Records(this.request, this.shop.owner);
  }

  button(page: Page, romanian: string, english: string) {
    return page.getByRole('button', { name: this.say(romanian, english), exact: true });
  }

  link(page: Page, romanian: string, english: string) {
    return page.getByRole('link', { name: this.say(romanian, english), exact: true });
  }

  box(page: Page, romanian: string, english: string) {
    const label = this.say(romanian, english).replace(/[()]/g, '\\$&');
    return page
      .getByRole('main')
      .getByLabel(new RegExp(`^\\s*${label}\\s*(\\((opțional|optional)\\))?\\s*$`));
  }

  heading(page: Page, romanian: string, english: string) {
    return page.getByRole('heading', { name: this.say(romanian, english), exact: true });
  }

  /** What can be done stands next to the heading on a desktop, and in a menu on a phone. */
  async choose(page: Page, romanian: string, english: string): Promise<void> {
    const way = this.button(page, romanian, english).or(this.link(page, romanian, english));
    const menu = this.button(page, 'Mai multe acțiuni', 'More actions');
    await expect(way.or(menu).first()).toBeVisible();
    if (await menu.isVisible()) {
      await menu.click();
    }
    await way.click();
  }

  async signIn(page: Page, { email, password }: Person): Promise<void> {
    await page.goto('/sign-in');
    await page.getByRole('textbox', { name: 'Email' }).fill(email);
    await page.getByLabel(this.say('Parolă', 'Password'), { exact: true }).fill(password);
    await this.button(page, 'Intră în cont', 'Sign in').click();
    await expect(page).toHaveURL('/today');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }

  /** Somebody with a browser of their own, like a customer. */
  async visit(address: string, look: (page: Page) => Promise<void>): Promise<void> {
    const locale = this.say('ro-RO', 'en-GB');
    const context = await this.browser.newContext({ locale });
    this.received.listenTo(context);
    const page = await context.newPage();
    await page.goto(address);
    await look(page);
    await this.received.all();
    await context.close();
  }

  nextLinkTo(address: string): Promise<string> {
    return this.mailbox.nextLinkTo(address);
  }

  /** The one message that has come to an address since the last time. */
  async newMessageTo(address: string): Promise<Email> {
    const before = this.emails.get(address) ?? 0;
    await expect
      .poll(async () => (await this.mailbox.allTo(address)).length, {
        message: `A new message for ${address}`,
        timeout: 20_000,
      })
      .toBeGreaterThan(before);
    this.emails.set(address, before + 1);
    const [newest] = await this.mailbox.allTo(address);
    return newest;
  }

  /** After the jobs have run, nobody has more than what {@link newMessageTo} has given out. */
  async expectNothingElse(): Promise<void> {
    for (const address of this.addresses()) {
      const arrived = (await this.mailbox.allTo(address)).map(({ subject, text }) =>
        subject === 'SMS' ? text : subject,
      );
      expect(arrived, `Messages to ${address}`).toHaveLength(this.emails.get(address) ?? 0);
    }
  }

  addresses(): string[] {
    return [this.radu, this.dan, this.ioana].flatMap(({ email, phone }) => [email, inbox(phone)]);
  }

  /** What nobody outside of this shop may ever see. */
  secrets(): string[] {
    const people = [this.radu, this.dan, this.ioana].flatMap(({ name, phone, email, plate }) => [
      name,
      phone,
      email,
      plate,
    ]);
    const { name: shop, owner } = this.shop;
    const team = [owner, this.colleague].flatMap(({ fullName, email }) => [fullName, email]);
    return [shop, this.note, ...team, ...people];
  }
}

/** Where the stack brings an SMS to a phone. */
const inbox = (phone: string) => `4${withoutSpaces(phone)}@sms.invalid`;

/** On a phone the rest of the form is behind a line that opens it. */
async function showAll(page: Page, garage: Garage): Promise<void> {
  const more = page.getByText(
    garage.say('Kilometraj, VIN, ITP și altele', 'Mileage, VIN, inspection and more'),
  );
  if (await more.isVisible()) {
    await more.click();
  }
}

async function pick(garage: Garage, page: Page, plate: string): Promise<void> {
  const search = page
    .getByRole('main')
    .getByRole('combobox', { name: garage.say('Mașina', 'Vehicle') });
  const change = garage.button(page, 'Schimbă', 'Change');
  await expect(search.or(change).first()).toBeVisible();
  if (await change.isVisible()) {
    await change.click();
  }
  await search.fill(plate);
  await page.getByRole('option', { name: plateAsShown(plate) }).click();
}

const save = (garage: Garage, page: Page) =>
  garage.button(page, 'Salvează programarea', 'Save the appointment').click();

/** A phone shows the day of one mechanic at a time. */
async function openDay(garage: Garage, page: Page, day: string, whose: string): Promise<void> {
  await open(page, `/calendar?day=${day}`);
  const choice = page
    .getByRole('main')
    .getByRole('combobox', { name: garage.say('Mecanic', 'Mechanic') });
  if ((page.viewportSize()?.width ?? 0) < 600) {
    const mechanic = choice.getByRole('option', { name: whose });
    await choice.selectOption(await mechanic.getAttribute('value'));
  }
}

async function expectVisit(garage: Garage, page: Page, time: string): Promise<void> {
  await expect(garage.heading(page, 'Programare', 'Appointment')).toBeVisible();
  await expect(page.getByRole('main')).toContainText(time);
}

/** A finished oil change with one line, typed by hand. */
async function changeOil(
  garage: Garage,
  page: Page,
  { mileage, price }: { mileage: string; price: string },
): Promise<void> {
  await garage.box(page, 'Kilometraj', 'Mileage (km)').fill(mileage);
  await page.getByRole('radio', { name: garage.say('Gata', 'Done') }).check();
  await garage.box(page, 'Ce s-a lucrat', 'Work done').fill('Ulei 5W-30');
  await garage.button(page, 'Adaugă piesă', 'Add part').click();
  const line = page.getByRole('group', { name: garage.say('Rândul', 'Line') }).last();
  await line.getByLabel(garage.say('Descriere', 'Description')).fill('Ulei');
  await line.getByLabel(garage.say('Cantitate', 'Quantity')).fill('1');
  await line.getByLabel(garage.say('Preț unitar', 'Unit price')).fill(price);
  await page
    .getByRole('checkbox', {
      name: garage.say('Schimb ulei și filtre', 'Oil and filter change'),
    })
    .check();
  await expectAccessible(page);
  await garage.button(page, 'Salvează lucrarea', 'Save work order').click();
  await expect(garage.heading(page, 'Lucrare', 'Work order')).toBeVisible();
}

/** Monday: the shop sets itself up, and somebody calls whom nobody knows. */
async function openTheShop(garage: Garage): Promise<void> {
  const { owner, shop, radu, colleague } = garage;
  const main = owner.getByRole('main');
  await garage.signIn(owner, shop.owner);
  await expect(garage.heading(owner, 'De aici începi', 'Start here')).toBeVisible();
  await expectAccessible(owner);

  await garage.link(owner, 'Pune programul service-ului', 'Set the opening hours').click();
  await expect(garage.box(owner, 'ITP', 'ITP inspection')).toBeDisabled();
  await garage
    .link(owner, 'Întâi pune telefonul service-ului.', 'First add the phone number of the shop.')
    .click();
  await garage.box(owner, 'Telefon', 'Phone').fill(SHOP_PHONE);
  await garage.button(owner, 'Salvează datele', 'Save details').click();
  await expect(garage.heading(owner, 'Date service', 'Shop details')).toBeVisible();

  await open(owner, '/shop/settings');
  await main.getByRole('checkbox', { name: garage.say('sâmbătă', 'Saturday') }).check();
  await main.getByLabel(garage.say('sâmbătă, până la', 'Saturday, to')).fill('13:00');
  const messages = main.getByRole('group', {
    name: garage.say('Mesaje către clienți', 'Messages to customers'),
  });
  await expect(messages.getByRole('checkbox')).toHaveCount(5);
  for (const kind of await messages.getByRole('checkbox').all()) {
    await expect(kind).not.toBeChecked();
    await kind.check();
  }
  // Ten for the first 14 days, and 100 a month after that.
  await expect(messages).toContainText(
    garage.say('0 din 10 SMS-uri până pe 15 mar. 2027', '0 of 10 SMS until 15 Mar 2027'),
  );
  await expectAccessible(owner);
  await garage.button(owner, 'Salvează setările', 'Save settings').click();
  await expect(
    owner.getByText(garage.say('Setările au fost salvate.', 'The settings were saved.')),
  ).toBeVisible();

  await open(owner, '/job-templates');
  await garage.button(owner, 'Adaugă lucrările obișnuite', 'Add the usual jobs').click();
  await expect(main).toContainText(
    garage.say('la 10.000 km sau 12 luni', 'every 10,000 km or 12 months'),
  );
  await expectAccessible(owner);

  await openFromMenu(owner, 'Calendar', garage.say('Cont', 'Account'));
  await expect(garage.heading(owner, 'Calendar', 'Calendar')).toBeVisible();
  await main
    .getByRole('link', { name: garage.say('Programează', 'Book') })
    .first()
    .click();
  await garage.button(owner, 'Nu știu mașina încă', 'I do not know the vehicle yet').click();
  await garage.box(owner, 'Numele clientului', 'Name of the customer').fill(radu.name);
  await garage.box(owner, 'Telefon', 'Phone').fill(radu.phone);
  await garage.box(owner, 'Ziua', 'Day').fill('2027-03-03');
  await garage.box(owner, 'De la', 'From').fill('10:00');
  await expect(garage.box(owner, 'Până la', 'To')).toHaveValue('11:00');
  await garage.box(owner, 'Mecanic', 'Mechanic').selectOption({ label: colleague.fullName });
  await main
    .getByRole('textbox', { name: garage.say('Ce are de făcut', 'What there is to do') })
    .fill(garage.note);
  await expectAccessible(owner);
  await save(garage, owner);
  await expectVisit(garage, owner, '10:00–11:00');
  await expect(main).toContainText(garage.say('Sună-l', 'Call them'));
  await expectAccessible(owner);
  for (const view of ['day', 'week', 'month']) {
    await open(owner, `/calendar?day=2027-03-03&view=${view}`);
    await expectAccessible(owner);
  }
}

/** Wednesday: the stranger comes, and gets a car, a job and a consent. */
async function takeInTheStranger(garage: Garage): Promise<void> {
  const { mechanic, colleague, radu } = garage;
  const main = mechanic.getByRole('main');
  await garage.signIn(mechanic, colleague);
  await expect(main).toContainText('10:00');
  await expect(main).toContainText(radu.name);
  await expectAccessible(mechanic);

  await open(mechanic, '/vehicles/new');
  await garage.box(mechanic, 'Număr de înmatriculare', 'Number plate').fill(radu.plate);
  await garage.box(mechanic, 'Marcă', 'Make').fill('Dacia');
  await garage.box(mechanic, 'Model', 'Model').fill('Logan');
  await mechanic.getByRole('combobox', { name: garage.say('Client', 'Customer') }).fill(radu.name);
  await mechanic.getByRole('option', { name: radu.name }).click();
  await garage.box(mechanic, 'Telefon', 'Phone').fill(radu.phone);
  await showAll(mechanic, garage);
  await main.getByLabel(garage.say('ITP', 'Inspection (ITP)')).fill('2027-04-10');
  await garage.button(mechanic, 'Salvează mașina', 'Save vehicle').click();
  await expect(mechanic.getByRole('heading', { name: 'Dacia Logan' })).toBeVisible();

  await open(mechanic, '/today');
  await main.getByRole('link', { name: radu.name }).first().click();
  await garage.link(mechanic, 'Alege mașina', 'Choose the vehicle').click();
  await garage
    .button(mechanic, 'Alege mașina din listă', 'Choose the vehicle from the list')
    .click();
  await pick(garage, mechanic, radu.plate);
  await save(garage, mechanic);
  await expectVisit(garage, mechanic, '10:00–11:00');

  await garage.link(mechanic, 'Începe lucrarea', 'Start the work').click();
  await expect(main).toContainText(garage.note);
  await changeOil(garage, mechanic, { mileage: '120000', price: '404.25' });
  await openDay(garage, mechanic, '2027-03-03', colleague.fullName);
  await expect(
    main
      .getByRole('listitem')
      .filter({ hasText: plateAsShown(radu.plate) })
      .first(),
  ).toContainText(garage.say('Gata', 'Done'));
}

/** In 12 months or after 10,000 km, whichever comes first. He agrees to emails, and comes again on Monday. */
async function bookTheNextVisit(garage: Garage): Promise<void> {
  const { owner, radu } = garage;
  const main = owner.getByRole('main');
  await open(owner, '/today');
  await openFromMenu(owner, garage.say('Mașini', 'Vehicles'), garage.say('Cont', 'Account'));
  await main
    .getByRole('link', { name: plateAsShown(radu.plate) })
    .first()
    .click();
  await expect(garage.heading(owner, 'Urmează', 'Coming up')).toBeVisible();
  await expect(main).toContainText(
    garage.language === 'RO'
      ? /la 130\.000\skm sau pe 3 mar\. 2028/
      : /at 130,000\skm or on 3 Mar 2028/,
  );
  await expectAccessible(owner);
  await main.getByRole('link', { name: radu.name }).first().click();
  await garage.choose(owner, 'Modifică clientul', 'Edit customer');
  await main.getByRole('textbox', { name: 'Email' }).fill(radu.email);
  await main
    .getByRole('checkbox', { name: garage.say('Email despre mașină', 'Emails about the vehicle') })
    .check();
  await expectAccessible(owner);
  await garage.button(owner, 'Salvează clientul', 'Save customer').click();
  await expect(main).toContainText(
    garage.say(
      'Email despre mașină, din 3 mar. 2027',
      'Emails about the vehicle, since 3 Mar 2027',
    ),
  );
  await expectAccessible(owner);

  await main
    .getByRole('link', { name: plateAsShown(radu.plate) })
    .first()
    .click();
  await main
    .getByRole('link', { name: garage.say('Programează', 'Book') })
    .first()
    .click();
  await garage.box(owner, 'Ziua', 'Day').fill('2027-03-08');
  await garage.box(owner, 'De la', 'From').fill('10:00');
  await save(garage, owner);
  await expectVisit(garage, owner, '10:00–11:00');
  await expect(main).toContainText(
    garage.say(
      'Clientul primește un email în câteva minute.',
      'The customer gets an email in a few minutes.',
    ),
  );
}

const plateAsShown = (plate: string) => plate.replace(/(\D+)(\d+)(\D+)/, '$1 $2 $3');

/** Romanian from the table of sentences in the plan. English has no table, so there it is the facts of the sentence. */
function expectSentence(garage: Garage, said: string, romanian: string, facts: string[]): void {
  if (garage.language === 'RO') {
    // As a subject it begins with a capital letter.
    expect(said.toLowerCase()).toContain(romanian.toLowerCase());
  } else {
    for (const fact of facts) {
      expect(said).toContain(fact);
    }
    expect(said).not.toMatch(/[ăâîșț]|expir[aă]\b|programar/i);
  }
}

test('a week in two shops, and what comes of it in spring', async ({ browser, request }) => {
  const clock = await Clock.startingAt('2027-03-01', '09:00');
  const garages = [
    await Garage.open('RO', clock, browser, request),
    await Garage.open('EN', clock, browser, request),
  ];
  const inBoth = (step: (garage: Garage) => Promise<void>) => Promise.all(garages.map(step));
  const expectNothingElse = async () => {
    await clock.letTheJobsRun();
    await inBoth((garage) => garage.expectNothingElse());
  };

  await test.step('Monday, 1 March: a new shop, and a stranger on the phone', () =>
    inBoth(openTheShop));

  await clock.moveTo('2027-03-03', '09:50');
  await test.step('Wednesday, 3 March: the stranger has a car now', () =>
    inBoth(takeInTheStranger));
  await test.step('and comes again', async () => {
    await inBoth(bookTheNextVisit);
    await expectNothingElse();
    await clock.moveTo('2027-03-03', '11:00');
    await inBoth(async (garage) => {
      const { radu } = garage;
      const { subject, text, from } = await garage.newMessageTo(radu.email);
      expect(from).toBe(
        garage.say(`${garage.shop.name} prin CarService`, `${garage.shop.name} via CarService`),
      );
      expectSentence(garage, subject, `te așteptăm luni 08.03.2027 la 10:00 cu ${radu.plate}.`, [
        ...['Monday', '10:00', radu.plate],
      ]);
      expect(withoutSpaces(text)).toContain(withoutSpaces(SHOP_PHONE));
      for (const secret of [radu.name, radu.phone, garage.note, garage.shop.owner.fullName]) {
        expect(withoutSpaces(text)).not.toContain(withoutSpaces(secret));
      }
    });
    await expectNothingElse();
  });

  await test.step('Sunday, 7 March: tomorrow', async () => {
    await clock.moveTo('2027-03-07', '09:55');
    await expectNothingElse();
    await clock.moveTo('2027-03-07', '10:01');
    await inBoth(async (garage) => {
      const { subject } = await garage.newMessageTo(garage.radu.email);
      expectSentence(
        garage,
        subject,
        `te așteptăm mâine, 08.03.2027, la 10:00 cu ${garage.radu.plate}.`,
        ['tomorrow', '10:00', garage.radu.plate],
      );
    });
  });

  await clock.moveTo('2027-03-08', '09:30');
  await test.step('Monday, 8 March: he wants no more messages, and two others come', () =>
    inBoth(async (garage) => {
      await stopMessages(garage);
      await meetTheOthers(garage);
    }));

  await test.step('Thursday, 11 March: 30 days before the papers of two cars expire', async () => {
    await clock.moveTo('2027-03-11', '09:55');
    await expectNothingElse();
    await clock.moveTo('2027-03-11', '10:01');
    await inBoth(async (garage) => {
      const { ioana } = garage;
      const { text } = await garage.newMessageTo(inbox(ioana.phone));
      const shop = garage.shop.name;
      expectSentence(
        garage,
        text,
        `${shop}: RCA-ul masinii ${ioana.plate} expira pe 10.04.2027. Tel 0264555018. Stop: http`,
        [`${shop}: `, 'RCA', ioana.plate, '2027', '0264555018', 'Stop: http'],
      );
    });
    await inBoth(callWhoeverWasNotTold);
    await expectNothingElse();
  });

  await test.step('Tuesday, 25 May: 14 days before the oil of another car is due', async () => {
    await clock.moveTo('2027-05-24', '10:05');
    await expectNothingElse();
    await clock.moveTo('2027-05-25', '10:01');
    await inBoth(async (garage) => {
      const { dan } = garage;
      const { subject } = await garage.newMessageTo(dan.email);
      expectSentence(
        garage,
        subject,
        `${dan.plate} se apropie de Schimb ulei și filtre (08.06.2027 sau 105.000 km).`,
        [dan.plate, 'Oil and filter change', '2027', '105,000 km'],
      );
      await garage.signIn(garage.owner, garage.shop.owner);
      await garage.signIn(garage.mechanic, garage.colleague);
      await bookWhoHeardOfIt(garage);
    });
    await expectNothingElse();
    await clock.moveTo('2027-05-25', '12:00');
    await inBoth(async (garage) => {
      const { dan } = garage;
      await garage.newMessageTo(dan.email);
      await garage.newMessageTo(dan.email);
    });
    await expectNothingElse();
  });

  await test.step('on the same day: one of the two was for somebody else', async () => {
    await inBoth(giveItToAnother);
    await clock.moveTo('2027-05-25', '12:30');
    await inBoth(async (garage) => {
      const { ioana, shop } = garage;
      const { text } = await garage.newMessageTo(inbox(ioana.phone));
      expectSentence(
        garage,
        text,
        `${shop.name}: te asteptam joi 27.05.2027 la 14:00 cu ${ioana.plate}. Tel 0264555018. Stop: http`,
        [shop.name, 'Thursday', '14:00', ioana.plate],
      );
    });
    await expectNothingElse();
  });

  await test.step('at 21:00: the mechanic is ill tomorrow', async () => {
    await clock.moveTo('2027-05-25', '21:00');
    await inBoth(freeTheDayOfTheMechanic);
    await clock.moveTo('2027-05-25', '21:30');
    await expectNothingElse();
    await clock.moveTo('2027-05-26', '08:55');
    await expectNothingElse();
    await clock.moveTo('2027-05-26', '09:01');
    await inBoth(async (garage) => {
      const { dan } = garage;
      const { subject } = await garage.newMessageTo(dan.email);
      expectSentence(
        garage,
        subject,
        `programarea pentru ${dan.plate} s-a mutat pe miercuri 26.05.2027 la 11:00.`,
        [dan.plate, 'Wednesday', '11:00'],
      );
    });
  });

  await test.step('Wednesday, 26 May: the work, and what three months have brought', async () => {
    await inBoth(workAndReport);
    await expectNothingElse();
  });

  await test.step('and nobody has anything of the other shop', async () => {
    const [first, second] = garages;
    for (const [garage, neighbour] of [
      [first, second],
      [second, first],
    ]) {
      await lookForTheNeighbour(garage, neighbour, request);
    }
  });
  await inBoth(async ({ owner, mechanic }) => {
    await owner.context().close();
    await mechanic.context().close();
  });
});

async function stopMessages(garage: Garage): Promise<void> {
  const { owner, radu, shop } = garage;
  await garage.visit(await garage.nextLinkTo(radu.email), async (page) => {
    await expect(page.getByRole('heading', { level: 1 })).toContainText(shop.name);
    await expectAccessible(page);
    for (const secret of [radu.name, radu.plate, plateAsShown(radu.plate), radu.phone]) {
      await expect(page.locator('body')).not.toContainText(secret);
    }
    await garage.button(page, 'Nu mai vreau mesaje', 'No more messages').click();
    await expect(page.locator('body')).toContainText(
      garage.say(
        `Gata. Nu mai primești mesaje de la ${shop.name}.`,
        `Done. You get no more messages from ${shop.name}.`,
      ),
    );
    await expectAccessible(page);
  });
  await open(owner, '/today');
  await openFromMenu(owner, garage.say('Clienți', 'Customers'), garage.say('Cont', 'Account'));
  const main = owner.getByRole('main');
  await main.getByRole('link', { name: radu.name }).first().click();
  await expect(main).toContainText(
    garage.say('A oprit mesajele pe 8 mar. 2027.', 'Stopped the messages on 8 Mar 2027.'),
  );
  await expectAccessible(owner);
  await openDay(garage, owner, '2027-03-08', garage.say('Fără mecanic', 'No mechanic'));
  await main
    .getByRole('link', { name: plateAsShown(radu.plate) })
    .first()
    .click();
  await garage.choose(owner, 'Nu a venit', 'Did not come');
  await expect(
    main.getByRole('status').filter({ hasText: garage.say('Nu a venit', 'Did not come') }),
  ).toBeVisible();
}

/** One drives a taxi and has the oil changed every three months, the other one wants SMS. */
async function meetTheOthers(garage: Garage): Promise<void> {
  const { owner, records, dan, ioana } = garage;
  const main = owner.getByRole('main');
  const drive = async (one: Customer, consents: object, papers: object) => {
    const { name, phone, email } = one;
    const nothing = { emailConsent: false, smsConsent: false, marketingConsent: false };
    const customerId = await records.add('customers', {
      name,
      phone,
      email,
      ...nothing,
      ...consents,
    });
    const car = { licensePlate: one.plate, brand: 'Skoda', model: 'Octavia' };
    return records.add('vehicles', { ...car, customerId, ...papers });
  };
  const taxi = await drive(dan, { emailConsent: true }, {});
  await drive(
    ioana,
    { smsConsent: true, preferredChannel: 'SMS' },
    { insuranceExpiresOn: '2027-04-10' },
  );
  await open(owner, `/service-records/new?vehicleId=${taxi}`);
  await changeOil(garage, owner, { mileage: '90000', price: '200.10' });
  await open(owner, `/vehicles/${taxi}`);
  const oil = garage.say('Schimb ulei și filtre', 'Oil and filter change');
  const more = owner.getByRole('button', {
    name: garage.say(`Mai multe pentru ${oil}`, `More for ${oil}`),
  });
  const interval = owner
    .getByRole('link', { name: new RegExp(garage.say('^Alt interval', '^Other interval')) })
    .or(owner.getByRole('button', { name: garage.say('Alt interval', 'Other interval') }));
  await expect(more.or(interval).first()).toBeVisible();
  if (await more.isVisible()) {
    await more.click();
  }
  await interval.first().click();
  await garage.box(owner, 'Kilometri', 'Kilometres').fill('15000');
  await garage.box(owner, 'Luni', 'Months').fill('3');
  await expectAccessible(owner);
  await garage.button(owner, 'Salvează', 'Save').click();
  await expect(main).toContainText(
    garage.language === 'RO'
      ? /la 105\.000\skm sau pe 8 iun\. 2027/
      : /at 105,000\skm or on 8 Jun 2027/,
  );
}

async function callWhoeverWasNotTold(garage: Garage): Promise<void> {
  const { owner, radu, ioana } = garage;
  const main = owner.getByRole('main');
  await open(owner, '/today');
  await openFromMenu(owner, garage.say('De sunat', 'To call'), garage.say('Cont', 'Account'));
  await expect(main).toContainText(plateAsShown(radu.plate));
  await expect(main.getByRole('link', { name: radu.phone })).toBeVisible();
  await expect(main).not.toContainText(plateAsShown(ioana.plate));
  await expectAccessible(owner);
  await main
    .getByRole('button', { name: garage.say('Am vorbit cu clientul', 'I spoke to the customer') })
    .click();
  // For five seconds it can be taken back.
  await expect(garage.heading(owner, 'Nimeni de sunat', 'Nobody to call')).toBeVisible({
    timeout: 15_000,
  });
  await expectAccessible(owner);
}

async function bookWhoHeardOfIt(garage: Garage): Promise<void> {
  const { owner, mechanic, colleague, dan } = garage;
  const main = owner.getByRole('main');
  await open(owner, '/due?show=all');
  await expect(main).toContainText(
    garage.say('Clientul știe, email pe 25 mai 2027', 'The customer knows, email on 25 May 2027'),
  );
  await garage
    .link(owner, `Programează ${plateAsShown(dan.plate)}`, `Book ${plateAsShown(dan.plate)}`)
    .click();
  await garage.box(owner, 'Ziua', 'Day').fill('2027-05-26');
  await garage.box(owner, 'De la', 'From').fill('08:30');
  await garage.box(owner, 'Mecanic', 'Mechanic').selectOption({ label: colleague.fullName });
  await save(garage, owner);
  await expectVisit(garage, owner, '08:30–09:30');

  await open(mechanic, '/appointments/new');
  await pick(garage, mechanic, dan.plate);
  await garage.box(mechanic, 'Ziua', 'Day').fill('2027-05-27');
  await garage.box(mechanic, 'De la', 'From').fill('14:00');
  await save(garage, mechanic);
  await expectVisit(garage, mechanic, '14:00–15:00');
}

/** The mechanic had chosen the wrong car. Whoever was told of it by mistake has to be called. */
async function giveItToAnother(garage: Garage): Promise<void> {
  const { mechanic, dan, ioana } = garage;
  const main = mechanic.getByRole('main');
  await garage.choose(mechanic, 'Mută', 'Move');
  await pick(garage, mechanic, ioana.plate);
  await save(garage, mechanic);
  await expectVisit(garage, mechanic, '14:00–15:00');
  await expect(main).toContainText(ioana.name);
  await expect(main).toContainText(
    garage.say(
      `${dan.name} știe de programarea din 27 mai 2027. Sună și spune-i că nu mai este valabilă.`,
      `${dan.name} knows of the appointment on 27 May 2027. Call and say that it is no longer valid.`,
    ),
  );
  await expect(main.getByRole('link', { name: dan.phone })).toBeVisible();
  await expectAccessible(mechanic);
}

/** A message leaves at nine, and by then the customer is here: so the page says to call. */
async function freeTheDayOfTheMechanic(garage: Garage): Promise<void> {
  const { owner, colleague, shop, dan } = garage;
  const main = owner.getByRole('main');
  await open(owner, '/calendar?day=2027-05-26');
  await garage.link(owner, 'Zile libere', 'Days off').click();
  await garage.box(owner, 'Cine', 'Who').selectOption({ label: colleague.fullName });
  await expect(main).toContainText(garage.say('De mutat', 'To move'));
  await garage.button(owner, 'Salvează zilele libere', 'Save the days off').click();
  await expect(main).toContainText(
    garage.say('Mută întâi programările.', 'Move the appointments first.'),
  );
  await expectAccessible(owner);

  await openDay(garage, owner, '2027-05-26', colleague.fullName);
  await main
    .getByRole('link', { name: plateAsShown(dan.plate) })
    .first()
    .click();
  await garage.choose(owner, 'Anulează', 'Cancel appointment');
  const question = owner.getByRole('alertdialog');
  await expect(question).toContainText(
    garage.say(
      'Un mesaj ar ajunge prea târziu. Sună clientul.',
      'A message would arrive too late. Call the customer.',
    ),
  );
  await expectAccessible(owner);
  await question.getByRole('button', { name: garage.say('Păstreaz-o', 'Keep it') }).click();
  await expect(question).toBeHidden();
  await garage.choose(owner, 'Mută', 'Move');
  await garage.box(owner, 'De la', 'From').fill('11:00');
  await garage.box(owner, 'Mecanic', 'Mechanic').selectOption({ label: shop.owner.fullName });
  await save(garage, owner);
  await expectVisit(garage, owner, '11:00–12:00');
  await expect(main).toContainText(
    garage.say('Poate fi prea târziu. Sună clientul.', 'That may be too late. Call the customer.'),
  );
  await expect(main.getByRole('link', { name: dan.phone }).first()).toBeVisible();
  await expectAccessible(owner);

  await open(owner, '/calendar?day=2027-05-26');
  await garage.link(owner, 'Zile libere', 'Days off').click();
  await garage.box(owner, 'Cine', 'Who').selectOption({ label: colleague.fullName });
  await garage.button(owner, 'Salvează zilele libere', 'Save the days off').click();
  await expect(garage.heading(owner, 'Calendar', 'Calendar')).toBeVisible();
  await openDay(garage, owner, '2027-05-26', colleague.fullName);
  await expect(main).toContainText(garage.say('Liber', 'Off'));
  await expectAccessible(owner);
}

async function workAndReport(garage: Garage): Promise<void> {
  const { owner, mechanic, dan, radu } = garage;
  const main = owner.getByRole('main');
  const money = (amount: string) =>
    garage.language === 'RO' ? `${amount.replace('.', ',')} lei` : amount;
  await open(owner, '/today');
  await expect(main).toContainText('11:00');
  await garage.link(owner, 'Începe lucrarea', 'Start the work').first().click();
  await changeOil(garage, owner, { mileage: '101000', price: '150.30' });

  await open(owner, '/today');
  await expect(main).toContainText(
    garage.say('Luna aceasta: 1 lucrare terminată, ', 'This month: 1 finished job, '),
  );
  await expectAccessible(owner);
  await garage.link(owner, 'Vezi raportul', 'See the report').click();
  await owner
    .getByRole('radio', { name: garage.say('Ultimele 12 luni', 'Last 12 months') })
    .check();
  const shown = async () => ((await main.textContent()) ?? '').replace(/\s+/g, ' ');
  // 404.25 and 200.10 in March, 150.30 in May.
  await expect.poll(shown).toContain(money('754.65'));
  await expect.poll(shown).toContain(garage.say('3 lucrări terminate', '3 finished jobs'));
  const best = main.getByRole('table', {
    name: garage.say('Clienții cu cel mai mare total', 'Customers with the highest total'),
  });
  await expect(best.getByRole('row').nth(1)).toContainText(radu.name);
  await expect(best.getByRole('row').nth(2)).toContainText(dan.name);
  await expect(best.getByRole('row').nth(2)).toContainText(garage.say('350,40', '350.40'));
  await expectAccessible(owner);

  await open(owner, '/audit-log');
  await expectAccessible(owner);
  await open(mechanic, '/today');
  await expect(mechanic.getByRole('main')).toContainText(
    garage.say('Ai liber azi.', 'You have the day off.'),
  );
  await expect(mechanic.getByRole('main')).not.toContainText('150');
  await expectAccessible(mechanic);
}

/** In every answer and every message so far, and behind the addresses of what the neighbour has. */
async function lookForTheNeighbour(
  garage: Garage,
  neighbour: Garage,
  request: APIRequestContext,
): Promise<void> {
  const { owner, records } = garage;
  const others = neighbour.records;
  const ids = async (path: string, list = 'items') => {
    const found = (await (await others.send('GET', path)).json()) as Record<
      string,
      { id: string }[]
    >;
    return found[list].map(({ id }) => id);
  };
  const days = 'from=2027-05-01&to=2027-05-31';
  const addresses = [
    ...(await ids('/vehicles')).map((id) => `/vehicles/${id}`),
    ...(await ids('/customers')).map((id) => `/customers/${id}`),
    ...(await ids('/service-records')).map((id) => `/service-records/${id}`),
    ...(await ids(`/appointments?${days}`, 'appointments')).map((id) => `/appointments/${id}`),
  ];
  expect(addresses.length).toBeGreaterThanOrEqual(3 + 3 + 3 + 2);
  for (const address of addresses) {
    await owner.goto(address);
    await expect(owner.getByRole('main').getByRole('alert')).toBeVisible();
  }
  for (const page of [
    '/vehicles',
    '/customers',
    '/service-records',
    '/due?show=all',
    '/calendar?view=month',
    '/reports?period=year',
    '/audit-log',
    '/search?q=Dacia',
  ]) {
    await open(owner, page);
  }
  const own = withoutSpaces(JSON.stringify(await (await records.send('GET', '/messages')).json()));
  const all = withoutSpaces(await garage.received.all()) + own;
  const found = (secrets: string[]) => secrets.filter((one) => all.includes(withoutSpaces(one)));
  // Without this the search would find nothing because there is nothing.
  expect(found(garage.secrets())).toContain(garage.dan.plate);
  expect(found(neighbour.secrets()), `What ${garage.shop.name} received of its neighbour`).toEqual(
    [],
  );

  const own_ = new Set([...garage.addresses(), garage.shop.owner.email, garage.colleague.email]);
  for (const secret of [
    garage.shop.name,
    garage.radu.plate,
    garage.dan.plate,
    garage.ioana.plate,
  ]) {
    const answer = await request.get(`${MAILBOX}/api/v1/search`, {
      params: { query: `"${secret}"`, limit: 200 },
    });
    const { messages } = (await answer.json()) as { messages: { To: { Address: string }[] }[] };
    expect(messages.length, `Messages with ${secret}`).toBeGreaterThan(0);
    const strangers = messages.flatMap(({ To }) => To.map(({ Address }) => Address));
    expect(strangers.filter((address) => !own_.has(address))).toEqual([]);
  }
}
