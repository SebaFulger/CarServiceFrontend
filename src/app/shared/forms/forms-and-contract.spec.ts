import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { fireEvent, screen, waitFor } from '@testing-library/dom';
import { bodyOf, currentUser, nextRequest, refuse } from '../../../testing/api';
import { mistakeIn, openApp, textOf } from '../../../testing/open-app';
import {
  APPOINTMENT,
  calendarOf,
  CUSTOMER,
  INVITATION,
  pageOf,
  RECORD,
  SETTINGS,
  SHOP,
  TEMPLATE,
  VEHICLE,
  VLAD,
} from '../../../testing/records';
import {
  AcceptInvitationRequest,
  ChangeEmailRequest,
  ChangePasswordRequest,
  ChangeVehicleCustomerRequest,
  ConfirmRegistrationRequest,
  CreateAppointmentRequest,
  CreateCustomerRequest,
  CreateJobTemplateRequest,
  CreateServiceRecordRequest,
  CreateTimeOffRequest,
  CreateVehicleRequest,
  InviteUserRequest,
  LoginRequest,
  PasswordResetRequest,
  RegisterRequest,
  ResetPasswordRequest,
  Role,
  SetMaintenanceRequest,
  UpdateAppointmentRequest,
  UpdateCurrentUserRequest,
  UpdateCustomerRequest,
  UpdateJobTemplateRequest,
  UpdateServiceRecordRequest,
  UpdateShopRequest,
  UpdateShopSettingsRequest,
  UpdateUserRequest,
  UpdateVehicleRequest,
} from '../../core/api/models';

interface Typed {
  readonly label: string | RegExp;
  /** The longest, largest or oddest text that the contract allows. */
  readonly allowed: string;
  /** What is sent for it, if not the same text. */
  readonly sent?: unknown;
  /** The first that it does not allow. Left out where the client leaves the limit to the server. */
  readonly refused: readonly string[];
}
/** Chosen, or known to the app, so there is nothing to get wrong. */
interface Given {
  readonly sent: unknown;
}

interface Form<Body> {
  readonly page: string;
  readonly as?: Role;
  /** What the page loads before it shows the form. */
  readonly data?: readonly [url: string, answer: object];
  /** What has to be done first to see the form. */
  readonly open?: () => Promise<void>;
  readonly button: string;
  /** What the button says meanwhile, if not that something is being saved. */
  readonly busy?: string;
  readonly send: readonly [method: string, url: string];
  /** One entry for every property of the request body in the contract. */
  readonly body: Record<keyof Body, Typed | Given>;
}

const x = (length: number) => 'x'.repeat(length);

function text(label: string | RegExp, max: number, optional = false): Typed {
  return { label, allowed: x(max), refused: [x(max + 1), ...(optional ? [] : ['', ' '])] };
}

function phone(label: string | RegExp): Typed {
  const allowed = '+40 (744) 118.203 / 0264-55501';
  return { label, allowed, refused: [`${allowed}8`, '0744', '0744 118 203 int. 4'] };
}

/** 200 characters. */
const LONGEST_WEBSITE = `https://${x(189)}.ro`;
/** 254 characters, within the limits for each part of an address. */
const LONGEST_EMAIL = `${x(64)}@${x(63)}.${x(63)}.${x(58)}.ro`;
const email: Typed = {
  label: 'Email',
  allowed: LONGEST_EMAIL,
  refused: [
    LONGEST_EMAIL.replace('.ro', '.com'),
    `${x(65)}@nord.test`,
    'ioana',
    'ioana@',
    'ioana@localhost',
    'io ana@nord.test',
    'fără@exemplu.ro',
    'ana@mașină.ro',
    '',
  ],
};
/** 72 bytes, sent with the spaces around it. */
const LONGEST_PASSWORD = ` ${'ș'.repeat(35)} `;
const newPassword = (label: string): Typed => ({
  label,
  allowed: LONGEST_PASSWORD,
  refused: [`${LONGEST_PASSWORD}a`, 'parola-de-1', ''],
});

const customer: Record<keyof CreateCustomerRequest, Typed | Given> = {
  name: text('Numele persoanei sau al firmei', 120),
  phone: phone(/Telefon/),
  email: { ...email, label: /^Email \(/, refused: email.refused.filter(Boolean) },
  address: text(/Adresă/, 200, true),
  notes: text(/Note/, 2000, true),
  preferredChannel: { sent: undefined },
  smsConsent: { sent: false },
  emailConsent: { sent: false },
  marketingConsent: { sent: false },
};

function expiry(label: RegExp): Typed {
  return { label, allowed: '2100-12-31', refused: ['2101-01-01', '1949-12-31'] };
}

const vehicle: Record<keyof Omit<CreateVehicleRequest, 'customerId'>, Typed | Given> = {
  licensePlate: {
    label: 'Număr de înmatriculare',
    allowed: 'Ü-B-C-D-E-F-G-H 1234',
    refused: ['Ü-B-C-D-E-F-G-H--1234', 'ABCDEFGHI1234', 'A', '- -', ''],
  },
  vin: {
    label: /VIN/,
    allowed: 'u-u-1-k-s-d-0-a-658123456',
    refused: ['u-u-1-k-s-d-0-a-65812-3456', 'UU1KSD0A65812345', 'UU1KSD0A65812345I'],
  },
  brand: text('Marcă', 60),
  model: text('Model', 60),
  year: {
    label: /An de fabricație/,
    allowed: '2027',
    sent: 2027,
    refused: ['2028', '1899', '17', '20I7', '2017.5'],
  },
  mileageKm: {
    label: /Kilometraj/,
    allowed: '9.999.999',
    sent: 9_999_999,
    refused: ['10.000.000', '-1', 'mult'],
  },
  engine: text(/Motor/, 60, true),
  fuel: { sent: undefined },
  colour: text(/Culoare/, 40, true),
  notes: text(/Note/, 2000, true),
  inspectionExpiresOn: expiry(/ITP/),
  insuranceExpiresOn: expiry(/RCA/),
  roadTaxExpiresOn: expiry(/Rovinietă/),
};

const work: Record<keyof Omit<UpdateServiceRecordRequest, 'version'>, Typed | Given> = {
  mechanicId: { sent: 'user-ioana' },
  serviceDate: {
    label: 'Data',
    allowed: '1950-01-01',
    refused: ['1949-12-31', '2026-12-23', ''],
  },
  mileageKm: {
    label: 'Kilometraj',
    allowed: '9.999.999',
    sent: 9_999_999,
    refused: ['10.000.000', '-1', '142380,5', 'mult', ''],
  },
  description: text('Ce s-a lucrat', 4000),
  status: { sent: 'DONE' },
  warrantyNote: text(/Garanție/, 200, true),
  // What is in a line is checked in `work-lines.spec.ts`.
  lines: { sent: [] },
  // Which of them can be ticked is checked in `service-record-form.spec.ts`.
  jobTemplateIds: { sent: [] },
  mileageOverrideReason: { sent: undefined },
};

const template: Record<keyof CreateJobTemplateRequest, Typed | Given> = {
  name: text('Nume', 120),
  description: text(/Ce s-a lucrat/, 4000, true),
  warrantyNote: text(/Garanție/, 200, true),
  lines: { sent: [] },
  // Its two limits are checked in `job-templates.spec.ts`.
  maintenance: { sent: {} },
};

const appointment: Record<keyof CreateAppointmentRequest, Typed | Given> = {
  vehicleId: { sent: undefined },
  contactName: text('Numele clientului', 120),
  contactPhone: phone(/Telefon/),
  day: {
    label: 'Ziua',
    allowed: '2028-12-22',
    refused: ['2026-12-21', '2028-12-23', ''],
  },
  startTime: { label: 'De la', allowed: '00:00', refused: [''] },
  endTime: { label: 'Până la', allowed: '23:59', refused: ['00:00', ''] },
  status: { sent: 'CONFIRMED' },
  mechanicId: { sent: 'user-ioana' },
  notes: text(/Ce are de făcut/, 500, true),
};

/** Every request body of the contract that the web app sends. */
const FORMS = {
  RegisterRequest: {
    page: '/register',
    button: 'Trimite linkul',
    busy: 'Se trimite…',
    send: ['POST', '/api/v1/auth/register'],
    body: { email, language: { sent: 'RO' } },
  } satisfies Form<RegisterRequest>,
  ConfirmRegistrationRequest: {
    page: '/confirm-registration#token-1',
    open: async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Continuă' }));
      (await nextRequest('POST', '/api/v1/auth/register/lookup')).flush({
        email: 'ioana@atelier-nord.test',
      });
    },
    button: 'Creează contul',
    busy: 'Se trimite…',
    send: ['POST', '/api/v1/auth/register/confirm'],
    body: {
      token: { sent: 'token-1' },
      shopName: text('Numele service-ului', 120),
      fullName: text('Numele tău', 120),
      password: newPassword('Parolă'),
      language: { sent: 'RO' },
      acceptedTerms: { sent: undefined },
    },
  } satisfies Form<ConfirmRegistrationRequest>,
  PasswordResetRequest: {
    page: '/forgot-password',
    button: 'Trimite linkul',
    send: ['POST', '/api/v1/auth/password-reset'],
    body: { email },
  } satisfies Form<PasswordResetRequest>,
  ResetPasswordRequest: {
    page: '/reset-password#token-1',
    button: 'Schimbă parola',
    send: ['POST', '/api/v1/auth/password-reset/confirm'],
    body: { token: { sent: 'token-1' }, newPassword: newPassword('Parola nouă') },
  } satisfies Form<ResetPasswordRequest>,
  AcceptInvitationRequest: {
    page: '/accept-invitation#token-1',
    open: async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Vezi invitația' }));
      (await nextRequest('POST', '/api/v1/auth/invitations/lookup')).flush(INVITATION);
    },
    button: 'Creează contul',
    busy: 'Se trimite…',
    send: ['POST', '/api/v1/auth/invitations/accept'],
    body: {
      token: { sent: 'token-1' },
      fullName: text('Numele tău', 120),
      password: newPassword('Parolă'),
    },
  } satisfies Form<AcceptInvitationRequest>,
  LoginRequest: {
    page: '/sign-in',
    button: 'Intră în cont',
    send: ['POST', '/api/v1/auth/login'],
    body: {
      email: { ...email, refused: [''] },
      password: { label: 'Parolă', allowed: x(200), refused: [''] },
    },
  } satisfies Form<LoginRequest>,
  ChangePasswordRequest: {
    page: '/account/password',
    as: 'READ_ONLY',
    button: 'Schimbă parola',
    send: ['PUT', '/api/v1/users/me/password'],
    body: {
      currentPassword: { label: 'Parola actuală', allowed: x(200), refused: [''] },
      newPassword: newPassword('Parola nouă'),
    },
  } satisfies Form<ChangePasswordRequest>,
  UpdateCurrentUserRequest: {
    page: '/account/name',
    as: 'READ_ONLY',
    data: ['/api/v1/users/me', currentUser('READ_ONLY')],
    button: 'Salvează numele',
    send: ['PUT', '/api/v1/users/me'],
    body: { fullName: text('Numele tău', 120), version: { sent: 4 } },
  } satisfies Form<UpdateCurrentUserRequest>,
  ChangeEmailRequest: {
    page: '/account/email',
    as: 'READ_ONLY',
    button: 'Trimite linkul',
    send: ['POST', '/api/v1/users/me/email-change'],
    body: {
      newEmail: { ...email, label: 'Emailul nou' },
      currentPassword: { label: 'Parola actuală', allowed: x(200), refused: [''] },
    },
  } satisfies Form<ChangeEmailRequest>,
  InviteUserRequest: {
    page: '/team/new',
    as: 'OWNER',
    button: 'Trimite invitația',
    busy: 'Se trimite…',
    send: ['POST', '/api/v1/invitations'],
    body: { email, role: { sent: 'MECHANIC' } },
  } satisfies Form<InviteUserRequest>,
  UpdateUserRequest: {
    page: '/team/user-vlad',
    as: 'OWNER',
    data: ['/api/v1/users/user-vlad', VLAD],
    button: 'Salvează modificările',
    send: ['PUT', '/api/v1/users/user-vlad'],
    body: {
      fullName: text('Nume', 120),
      role: { sent: 'MECHANIC' },
      active: { sent: true },
      version: { sent: 2 },
    },
  } satisfies Form<UpdateUserRequest>,
  UpdateShopRequest: {
    page: '/shop/edit',
    as: 'OWNER',
    data: ['/api/v1/shop', SHOP],
    button: 'Salvează datele',
    send: ['PUT', '/api/v1/shop'],
    body: {
      name: text('Numele service-ului', 120),
      taxId: text(/CUI/, 20, true),
      phone: phone(/Telefon/),
      address: text(/Stradă și număr/, 200, true),
      city: text(/Localitate/, 80, true),
      email: { ...email, label: /Email/, refused: email.refused.filter(Boolean) },
      website: {
        label: /Site/,
        allowed: LONGEST_WEBSITE,
        refused: [`${LONGEST_WEBSITE}x`, 'atelier', 'www atelier.ro', 'ftp://atelier.ro'],
      },
      currency: { sent: 'RON' },
      labourRate: {
        label: /Tarif pe oră/,
        allowed: '9.999.999.999,99',
        sent: 9_999_999_999.99,
        refused: ['10.000.000.000', '150,505', '-1', 'mult'],
      },
      language: { sent: 'RO' },
      reportFooter: text(/Text sub rapoarte/, 500, true),
      version: { sent: 5 },
    },
  } satisfies Form<UpdateShopRequest>,
  CreateCustomerRequest: {
    page: '/customers/new',
    as: 'MECHANIC',
    button: 'Salvează clientul',
    send: ['POST', '/api/v1/customers'],
    body: customer,
  } satisfies Form<CreateCustomerRequest>,
  UpdateCustomerRequest: {
    page: '/customers/customer-stefan/edit',
    as: 'MECHANIC',
    data: ['/api/v1/customers/customer-stefan', CUSTOMER],
    button: 'Salvează clientul',
    send: ['PUT', '/api/v1/customers/customer-stefan'],
    body: {
      ...customer,
      preferredChannel: { sent: 'SMS' },
      smsConsent: { sent: true },
      version: { sent: 6 },
    },
  } satisfies Form<UpdateCustomerRequest>,
  CreateVehicleRequest: {
    page: '/vehicles/new?customerId=customer-stefan',
    as: 'MECHANIC',
    data: ['/api/v1/customers/customer-stefan', CUSTOMER],
    button: 'Salvează mașina',
    send: ['POST', '/api/v1/vehicles'],
    body: { ...vehicle, customerId: { sent: 'customer-stefan' } },
  } satisfies Form<CreateVehicleRequest>,
  UpdateVehicleRequest: {
    page: '/vehicles/vehicle-logan/edit',
    as: 'MECHANIC',
    data: ['/api/v1/vehicles/vehicle-logan', VEHICLE],
    button: 'Salvează mașina',
    send: ['PUT', '/api/v1/vehicles/vehicle-logan'],
    body: {
      ...vehicle,
      fuel: { sent: 'DIESEL' },
      mileageOverrideReason: { sent: undefined },
      version: { sent: 3 },
    },
  } satisfies Form<UpdateVehicleRequest>,
  ChangeVehicleCustomerRequest: {
    page: '/vehicles/vehicle-logan/owner',
    as: 'MECHANIC',
    data: ['/api/v1/vehicles/vehicle-logan', { ...VEHICLE, customer: { id: 'x', name: 'Ana' } }],
    open: async () => {
      fireEvent.click(await screen.findByRole('radio', { name: /vândută/ }));
      fireEvent.click(await screen.findByRole('combobox', { name: 'Noul proprietar' }));
      (await nextRequest('GET', '/api/v1/customers')).flush(pageOf([CUSTOMER]));
      fireEvent.click(await screen.findByRole('option', { name: /Ștefan Țurcanu/ }));
    },
    button: 'Schimbă proprietarul',
    send: ['PUT', '/api/v1/vehicles/vehicle-logan/customer'],
    body: {
      customerId: { sent: 'customer-stefan' },
      mode: { sent: 'TRANSFER' },
      version: { sent: 3 },
    },
  } satisfies Form<ChangeVehicleCustomerRequest>,
  SetMaintenanceRequest: {
    page: '/vehicles/vehicle-logan/maintenance/new',
    as: 'MECHANIC',
    data: ['/api/v1/vehicles/vehicle-logan', VEHICLE],
    open: async () => {
      (await nextRequest('GET', '/api/v1/vehicles/vehicle-logan/maintenance')).flush({ items: [] });
      (await nextRequest('GET', '/api/v1/job-templates')).flush(pageOf([TEMPLATE]));
      fireEvent.change(await screen.findByLabelText('Lucrarea'), {
        target: { value: 'template-oil' },
      });
    },
    button: 'Salvează',
    send: ['PUT', '/api/v1/vehicles/vehicle-logan/maintenance/template-oil'],
    body: {
      doneOn: {
        label: 'Făcută ultima dată pe',
        allowed: '1950-01-01',
        refused: ['1949-12-31', '2026-12-23', ''],
      },
      doneKm: {
        label: /Kilometraj/,
        allowed: '9.999.999',
        sent: 9_999_999,
        refused: ['10.000.000', '-1', '142380,5'],
      },
      intervalKm: {
        label: /Kilometri/,
        allowed: '500.000',
        sent: 500_000,
        refused: ['499', '500.001', 'mult'],
      },
      intervalMonths: {
        label: /Luni/,
        allowed: '240',
        sent: 240,
        refused: ['0', '241', '1,5'],
      },
      version: { sent: undefined },
    },
  } satisfies Form<SetMaintenanceRequest>,
  CreateServiceRecordRequest: {
    page: '/vehicles/vehicle-logan/service-records/new',
    as: 'MECHANIC',
    data: ['/api/v1/vehicles/vehicle-logan', VEHICLE],
    button: 'Salvează lucrarea',
    send: ['POST', '/api/v1/service-records'],
    body: { ...work, vehicleId: { sent: 'vehicle-logan' }, appointmentId: { sent: undefined } },
  } satisfies Form<CreateServiceRecordRequest>,
  UpdateServiceRecordRequest: {
    page: '/service-records/record-oil/edit',
    as: 'MECHANIC',
    data: ['/api/v1/service-records/record-oil', { ...RECORD, jobTemplates: [], lines: [] }],
    button: 'Salvează lucrarea',
    send: ['PUT', '/api/v1/service-records/record-oil'],
    body: { ...work, mechanicId: { sent: 'user-vlad' }, version: { sent: 1 } },
  } satisfies Form<UpdateServiceRecordRequest>,
  CreateAppointmentRequest: {
    page: '/appointments/new',
    as: 'MECHANIC',
    open: async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Nu știu mașina încă' }));
      await screen.findByLabelText('Numele clientului');
    },
    button: 'Salvează programarea',
    send: ['POST', '/api/v1/appointments'],
    body: appointment,
  } satisfies Form<CreateAppointmentRequest>,
  UpdateAppointmentRequest: {
    page: '/appointments/appointment-1/edit',
    as: 'MECHANIC',
    data: [
      '/api/v1/appointments/appointment-1',
      { ...APPOINTMENT, vehicle: undefined, contactName: 'Radu' },
    ],
    button: 'Salvează programarea',
    send: ['PUT', '/api/v1/appointments/appointment-1'],
    body: { ...appointment, mechanicId: { sent: 'user-vlad' }, version: { sent: 3 } },
  } satisfies Form<UpdateAppointmentRequest>,
  CreateTimeOffRequest: {
    page: '/time-off/new',
    as: 'OWNER',
    data: ['/api/v1/appointments', calendarOf([])],
    open: async () => {
      const who = await screen.findByLabelText('Cine');
      await screen.findByRole('option', { name: 'Vlad Stănescu' });
      fireEvent.change(who, { target: { value: 'user-vlad' } });
    },
    button: 'Salvează zilele libere',
    send: ['POST', '/api/v1/time-off'],
    body: {
      mechanicId: { sent: 'user-vlad' },
      fromDay: { label: 'Prima zi', allowed: '2026-12-22', refused: [''] },
      toDay: {
        label: 'Ultima zi',
        allowed: '2027-02-19',
        refused: ['2027-02-20', '2026-12-21', ''],
      },
      notes: text(/Motiv/, 500, true),
    },
  } satisfies Form<CreateTimeOffRequest>,
  UpdateShopSettingsRequest: {
    page: '/shop/settings',
    as: 'OWNER',
    data: ['/api/v1/shop/settings', SETTINGS],
    open: async () => {
      (await nextRequest('GET', '/api/v1/shop')).flush(SHOP);
    },
    button: 'Salvează setările',
    send: ['PUT', '/api/v1/shop/settings'],
    // Its times are checked in `settings-form.spec.ts`.
    body: {
      openingHours: { sent: SETTINGS.openingHours },
      notices: { sent: [] },
      version: { sent: -1 },
    },
  } satisfies Form<UpdateShopSettingsRequest>,
  CreateJobTemplateRequest: {
    page: '/job-templates/new',
    as: 'OWNER',
    button: 'Salvează lucrarea obișnuită',
    send: ['POST', '/api/v1/job-templates'],
    body: template,
  } satisfies Form<CreateJobTemplateRequest>,
  UpdateJobTemplateRequest: {
    page: '/job-templates/template-oil',
    as: 'OWNER',
    data: ['/api/v1/job-templates/template-oil', { ...TEMPLATE, maintenance: {}, lines: [] }],
    button: 'Salvează lucrarea obișnuită',
    send: ['PUT', '/api/v1/job-templates/template-oil'],
    body: { ...template, version: { sent: 4 } },
  } satisfies Form<UpdateJobTemplateRequest>,
};

describe.each(Object.entries<Form<object>>(FORMS))('the form for %s', (_name, form) => {
  const properties = Object.entries<Typed | Given>(form.body);
  const typed = properties.filter((entry): entry is [string, Typed] => 'label' in entry[1]);

  const given = properties.filter(([, entry]) => !('label' in entry));

  beforeEach(() => {
    // Half past midnight in Romania, and still the day before in UTC.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T22:30:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function field({ label }: Typed): HTMLElement {
    return screen.getByLabelText(label);
  }

  function fill(entry: Typed, value: string): void {
    fireEvent.input(field(entry), { target: { value } });
    fireEvent.blur(field(entry));
  }

  function save(): void {
    fireEvent.click(screen.getByRole('button', { name: form.button }));
  }

  /** Opens the form with the longest text that is allowed in every field. */
  async function openFilled(): Promise<void> {
    await openApp(form.page, { as: form.as });
    if (form.data !== undefined) {
      (await nextRequest('GET', form.data[0])).flush(form.data[1]);
    }
    await form.open?.();
    await screen.findByRole('button', { name: form.button });
    typed.forEach(([, entry]) => {
      fill(entry, entry.allowed);
    });
  }

  it('sends whatever the contract allows, and nothing else', async () => {
    await openFilled();
    save();

    expect(bodyOf(await nextRequest(...form.send))).toEqual(
      Object.fromEntries(
        properties.map(([name, entry]) => [
          name,
          entry.sent ?? ('allowed' in entry ? entry.allowed : undefined),
        ]),
      ),
    );
  });

  it('stops the first thing the contract does not allow', async () => {
    await openFilled();

    for (const [, entry] of typed) {
      for (const value of entry.refused) {
        fill(entry, value);
        await waitFor(() => {
          expect(mistakeIn(field(entry)), `"${value}" in ${String(entry.label)}`).toBeTruthy();
        });
        save();
        TestBed.inject(HttpTestingController).expectNone(form.send[1]);
      }
      fill(entry, entry.allowed);
      await waitFor(() => {
        expect(mistakeIn(field(entry))).toBeUndefined();
      });
    }
  });

  it('puts what the server refuses next to its field', async () => {
    await openFilled();

    for (const [name, entry] of typed) {
      save();
      refuse(await nextRequest(...form.send), 400, 'VALIDATION_FAILED', {
        fields: { [name]: 'INVALID_FORMAT' },
      });
      await waitFor(() => {
        const mistaken = typed.filter(([, other]) => mistakeIn(field(other)));
        expect(mistaken.map(([other]) => other)).toEqual([name]);
        expect(document.activeElement).toBe(field(entry));
      });
      expect(screen.queryByRole('alert')).toBeNull();
    }
  });

  if (given.length === 0) {
    return;
  }

  it('says so when the server refuses what is not typed here', async () => {
    await openFilled();
    await new Promise((drawn) => setTimeout(drawn));
    const before = textOf(document.body);

    for (const [name] of given) {
      save();
      const request = await nextRequest(...form.send);
      await screen.findByRole('button', { name: form.busy ?? 'Se salvează…' });
      refuse(request, 400, 'VALIDATION_FAILED', { fields: { [name]: 'INVALID_VALUE' } });

      await screen.findByRole('button', { name: form.button });
      expect(textOf(document.body), `after ${name} was refused`).not.toBe(before);
    }
  });
});
