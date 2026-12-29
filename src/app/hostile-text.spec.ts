import { screen, waitFor, within } from '@testing-library/dom';
import { nextRequest } from '../testing/api';
import { usePhone } from '../testing/media';
import { openApp, textOf } from '../testing/open-app';
import {
  CUSTOMER,
  INVITATION,
  LOG_ENTRY,
  pageOf,
  PHOTO,
  RECORD,
  REPORT,
  SHOP,
  TEMPLATE,
  VEHICLE,
  VLAD,
} from '../testing/records';

/** Markup, quotes, an entity, a placeholder, an emoji, text from right to left and its control character. */
const ODD = `<img src=x onerror="alert(1)"> O'Neill &amp; {{ 7 * 7 }} $& 🚗 שלום \u202e`;
const SHOWN = ODD.trim();

const VEHICLES = '/api/v1/vehicles';
const RECORDS = '/api/v1/service-records';
const oddVehicle = {
  ...VEHICLE,
  brand: ODD,
  model: ODD,
  engine: ODD,
  colour: ODD,
  notes: ODD,
  customer: { id: 'customer-stefan', name: ODD, phone: ODD },
};
const oddCustomer = { ...CUSTOMER, name: ODD, phone: ODD, email: ODD, address: ODD, notes: ODD };
const oddRecord = {
  ...RECORD,
  vehicle: { ...RECORD.vehicle, brand: ODD, model: ODD },
  mechanic: { id: 'user-vlad', fullName: ODD },
  description: ODD,
  warrantyNote: ODD,
  lines: [{ ...RECORD.lines[0], description: ODD }],
};
const oddTemplate = { ...TEMPLATE, name: ODD, lines: oddRecord.lines };
const oddFile = {
  ...PHOTO,
  fileName: ODD,
  contentType: 'application/pdf',
  uploadedBy: { id: 'user-vlad', fullName: ODD },
};
const oddColleague = { ...VLAD, fullName: ODD };

interface Shown {
  readonly page: string;
  /** What the page asks for, in this order. */
  readonly data: readonly (readonly [url: string, answer: object])[];
  readonly shown: number;
  /** Where a list has fewer columns than a table. */
  readonly onPhone?: number;
}

describe.each(['desktop', 'phone'])('what people have typed, on a %s', (device) => {
  beforeEach(() => {
    if (device === 'phone') {
      usePhone();
    }
  });

  function times(): number {
    return textOf(document.body).split(SHOWN).length - 1;
  }

  /** Nothing of it may become an element, in the page or in the shadow of a dialog. */
  function images(): Element[] {
    return [...document.querySelectorAll('*')].flatMap((element) => [
      ...(element.shadowRoot?.querySelectorAll('img, [onerror]') ?? []),
      ...(element.matches('img, [onerror]') ? [element] : []),
    ]);
  }

  it.each<Shown>([
    { page: '/vehicles', data: [[VEHICLES, pageOf([oddVehicle])]], shown: 4, onPhone: 3 },
    {
      page: '/vehicles/vehicle-logan',
      data: [
        [`${VEHICLES}/vehicle-logan`, oddVehicle],
        [RECORDS, pageOf([oddRecord])],
        ['/api/v1/attachments', pageOf([oddFile])],
      ],
      shown: 12,
    },
    {
      page: '/customers',
      data: [['/api/v1/customers', pageOf([oddCustomer])]],
      shown: 3,
      onPhone: 2,
    },
    {
      page: '/customers/customer-stefan',
      data: [
        ['/api/v1/customers/customer-stefan', oddCustomer],
        [VEHICLES, pageOf([oddVehicle])],
      ],
      shown: 7,
    },
    {
      page: '/service-records',
      data: [[RECORDS, pageOf([oddRecord])]],
      shown: 4,
      onPhone: 5,
    },
    {
      page: '/service-records/record-oil',
      data: [
        [`${RECORDS}/record-oil`, oddRecord],
        ['/api/v1/attachments', pageOf([oddFile])],
      ],
      shown: 8,
    },
    { page: '/job-templates', data: [['/api/v1/job-templates', pageOf([oddTemplate])]], shown: 2 },
    {
      page: '/audit-log',
      data: [['/api/v1/audit-log', pageOf([{ ...LOG_ENTRY, user: oddColleague, reason: ODD }])]],
      shown: 2,
    },
    { page: '/team', data: [['/api/v1/users', pageOf([oddColleague, VLAD])]], shown: 1 },
    { page: '/team/user-vlad', data: [['/api/v1/users/user-vlad', oddColleague]], shown: 1 },
    { page: '/shop', data: [['/api/v1/shop', { ...SHOP, name: ODD, address: ODD }]], shown: 2 },
  ])('is shown as it is on $page', async ({ page, data, shown, onPhone = shown }) => {
    await openApp(page, { as: 'OWNER' });
    for (const [url, answer] of data) {
      (await nextRequest('GET', url)).flush(answer);
    }

    await waitFor(() => {
      expect(times()).toBe(device === 'phone' ? onPhone : shown);
    });
    expect(images()).toEqual([]);
  });

  it('is shown as it is in an invitation, before anyone has signed in', async () => {
    const user = await openApp('/accept-invitation#token-1');
    await user.click(await screen.findByRole('button', { name: 'Vezi invitația' }));
    (await nextRequest('POST', '/api/v1/auth/invitations/lookup')).flush({
      ...INVITATION,
      shopName: ODD,
    });

    await waitFor(() => {
      expect(times()).toBe(1);
    });
    expect(images()).toEqual([]);
  });

  it('is shown as it is to a customer who has a link', async () => {
    await openApp('/s#token-1');
    const [job] = REPORT.jobs;
    (await nextRequest('POST', '/api/v1/share/report')).flush({
      ...REPORT,
      shop: { name: ODD, website: 'javascript:alert(1)' },
      vehicle: { ...REPORT.vehicle, brand: ODD, model: ODD, engine: ODD },
      jobs: [{ ...job, description: ODD, warrantyNote: ODD, lines: oddRecord.lines }],
    });

    await waitFor(() => {
      expect(times()).toBe(8);
    });
    expect(images()).toEqual([]);
    const website = screen.getByRole('link', { name: 'javascript:alert(1)' });
    expect(website.getAttribute('href')).toMatch(/^unsafe:/);
  });

  it('is shown as it is in a question and in a short message', async () => {
    const user = await openApp('/team/user-vlad', { as: 'OWNER' });
    (await nextRequest('GET', '/api/v1/users/user-vlad')).flush(oddColleague);
    if (device === 'phone') {
      await user.click(await screen.findByRole('button', { name: 'Mai multe acțiuni' }));
    }
    await user.click(await screen.findByRole('button', { name: 'Scoate din echipă' }));

    const question = await screen.findByRole('alertdialog');
    expect(textOf(question)).toContain(`Scoți din echipă: ${SHOWN}?`);
    expect(images()).toEqual([]);
    await user.click(within(question).getByRole('button', { name: 'Scoate din echipă' }));
    (await nextRequest('DELETE', '/api/v1/users/user-vlad')).flush(null);

    const message = await waitFor(() => {
      const toast = document.querySelector('ion-toast');
      expect(toast?.message).toContain(SHOWN);
      return toast;
    });
    expect(textOf(message?.shadowRoot?.querySelector('.toast-message') ?? document.head)).toContain(
      SHOWN,
    );
    expect(images()).toEqual([]);
  });
});
