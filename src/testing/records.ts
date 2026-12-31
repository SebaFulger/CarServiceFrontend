import {
  ApiShopSettings,
  Appointment,
  Attachment,
  AuditEntry,
  Calendar,
  Customer,
  CustomerMessage,
  DueVehicle,
  InvitationPreview,
  JobTemplate,
  Maintenance,
  SearchResults,
  ServiceRecord,
  ServiceRecordItem,
  ServiceRecordPage,
  SharedReport,
  ShareLink,
  Shop,
  Today,
  User,
  UserPage,
  Vehicle,
  VehiclePage,
  WorkReport,
} from '../app/core/api/models';

export const CUSTOMER: Customer = {
  id: 'customer-stefan',
  name: 'Ștefan Țurcanu',
  phone: '0744 118 203',
  email: 'stefan.turcanu@posta.test',
  address: 'Str. Fabricii 12, Cluj-Napoca',
  notes: 'Sună după ora 16.',
  preferredChannel: 'SMS',
  smsConsentAt: '2026-12-01T08:00:00Z',
  vehicleCount: 2,
  createdAt: '2026-12-01T08:00:00Z',
  updatedAt: '2026-12-01T08:00:00Z',
  version: 6,
};

export const VEHICLE: Vehicle = {
  id: 'vehicle-logan',
  licensePlate: 'CJ12STF',
  vin: 'UU1KSD0A658123456',
  brand: 'Dacia',
  model: 'Logan MCV',
  year: 2017,
  engine: '1.5 dCi',
  fuel: 'DIESEL',
  colour: 'gri',
  mileageKm: 142380,
  notes: 'Prezon lipsă, roata dreapta spate.',
  inspectionExpiresOn: '2026-12-21',
  insuranceExpiresOn: '2026-12-22',
  roadTaxExpiresOn: '2027-06-30',
  customer: { id: 'customer-stefan', name: 'Ștefan Țurcanu', phone: '0744 118 203' },
  createdAt: '2026-12-01T08:00:00Z',
  updatedAt: '2026-12-01T08:00:00Z',
  version: 3,
};

export const RECORD: ServiceRecord = {
  id: 'record-oil',
  vehicle: { id: 'vehicle-logan', licensePlate: 'CJ12STF', brand: 'Dacia', model: 'Logan MCV' },
  mechanic: { id: 'user-vlad', fullName: 'Vlad Stănescu' },
  customer: { id: 'customer-stefan', name: 'Ștefan Țurcanu', phone: '0744 118 203' },
  serviceDate: '2026-12-18',
  mileageKm: 142380,
  description: 'Schimb ulei și filtre',
  status: 'DONE',
  warrantyNote: '12 luni la piese',
  jobTemplates: [{ id: 'template-oil', name: 'Schimb ulei' }],
  lines: [
    { kind: 'LABOR', description: 'Manoperă', quantity: 1.5, unitPrice: 150, lineTotal: 225 },
    { kind: 'PART', description: 'Ulei 5W30', quantity: 5, unitPrice: 83, lineTotal: 415 },
  ],
  total: 640,
  createdAt: '2026-12-18T10:00:00Z',
  updatedAt: '2026-12-18T10:00:00Z',
  version: 1,
};

/** A photo of the work above, which its mechanic has added. */
export const PHOTO: Attachment = {
  id: 'photo-pads',
  vehicleId: 'vehicle-logan',
  serviceRecordId: 'record-oil',
  kind: 'BEFORE',
  fileName: 'image.jpg',
  contentType: 'image/jpeg',
  sizeBytes: 640_000,
  uploadedBy: { id: 'user-vlad', fullName: 'Vlad Stănescu' },
  createdAt: '2026-12-18T10:00:00Z',
  url: 'http://storage.test/photo-pads?signature=1',
};

export const TEMPLATE: JobTemplate = {
  id: 'template-oil',
  name: 'Schimb ulei',
  description: 'Schimb ulei și filtre',
  warrantyNote: '6 luni',
  maintenance: { intervalKm: 10000, intervalMonths: 12 },
  lines: [
    { kind: 'LABOR', description: 'Manoperă ulei', quantity: 1 },
    { kind: 'PART', description: 'Ulei motor (litri)', quantity: 4.3 },
    { kind: 'PART', description: 'Filtru ulei', quantity: 1, unitPrice: 45 },
  ],
  updatedAt: '2026-12-01T08:00:00Z',
  version: 4,
};

export const FOUND: SearchResults = {
  vehicles: [
    {
      id: 'vehicle-logan',
      licensePlate: 'CJ12STF',
      brand: 'Dacia',
      model: 'Logan MCV',
      customerName: 'Ștefan Țurcanu',
    },
  ],
  customers: [{ id: 'customer-stefan', name: 'Ștefan Țurcanu', phone: '0744 118 203' }],
  serviceRecords: [
    {
      id: 'record-oil',
      vehicle: RECORD.vehicle,
      serviceDate: '2026-12-18',
      description: 'Schimb ulei și filtre',
    },
  ],
};

/** The oil of the car above is due by its kilometres a while before its day. */
export const OIL_DUE: Maintenance = {
  jobTemplate: { id: 'template-oil', name: 'Schimb ulei' },
  intervalKm: 10000,
  intervalMonths: 12,
  ownInterval: false,
  lastDoneOn: '2026-12-18',
  lastDoneKm: 142380,
  lastServiceRecordId: 'record-oil',
  nextDueOn: '2027-12-18',
  nextDueKm: 152380,
  dueOn: '2027-08-03',
  estimated: true,
  version: 2,
};

/** Ten o'clock on a Tuesday, for the car above. */
export const APPOINTMENT: Appointment = {
  id: 'appointment-1',
  day: '2027-01-12',
  startTime: '10:00',
  endTime: '11:00',
  status: 'CONFIRMED',
  mechanic: { id: 'user-vlad', fullName: 'Vlad Stănescu' },
  vehicle: { id: 'vehicle-logan', licensePlate: 'CJ12STF', brand: 'Dacia', model: 'Logan MCV' },
  customer: { id: 'customer-stefan', name: 'Ștefan Țurcanu', phone: '0744 118 203' },
  notes: 'Zgomot la frână',
  createdAt: '2027-01-02T08:00:00Z',
  updatedAt: '2027-01-02T08:00:00Z',
  version: 3,
};

/** Some days of the calendar, with the two who can be booked. */
export function calendarOf(
  appointments: readonly Appointment[],
  rest: Partial<Calendar> = {},
): Calendar {
  return {
    complete: true,
    appointments: [...appointments],
    timeOff: [],
    mechanics: [
      { id: 'user-ioana', fullName: 'Ioana Șerban' },
      { id: 'user-vlad', fullName: 'Vlad Stănescu' },
    ],
    ...rest,
  };
}

/** The morning of the appointment above, for an owner. */
export const TODAY: Today = {
  day: '2027-01-12',
  openJobs: { count: 1, oldestDay: '2026-12-18' },
  vehiclesToCall: 7,
  thisMonth: { jobs: 34, total: 28450 },
  lastMonth: { jobs: 31, total: 25900 },
};

/** The inspection has run out, and the oil is due by its kilometres. */
export const DUE: DueVehicle = {
  vehicle: RECORD.vehicle,
  customer: { id: 'customer-stefan', name: 'Ștefan Țurcanu', phone: '0744 118 203' },
  mileageKm: 142380,
  due: [
    { kind: 'INSPECTION', dueOn: '2027-01-05', estimated: false },
    {
      kind: 'MAINTENANCE',
      dueOn: '2027-01-20',
      dueKm: 152380,
      estimated: true,
      jobTemplate: { id: 'template-oil', name: 'Schimb ulei' },
    },
  ],
};

/** Its numbers do not fit together, so whoever adds something up shows something else. */
export const WORK_REPORT: WorkReport = {
  from: '2026-02-01',
  to: '2027-01-12',
  jobs: 34,
  total: 28450.3,
  months: [
    { month: '2026-12', jobs: 5, total: 12345678.9 },
    { month: '2027-01', jobs: 0, total: 0 },
  ],
  types: [{ jobTemplate: { id: 'template-oil', name: 'Schimb ulei' }, jobs: 12 }],
  jobsWithoutType: 3,
  customers: [
    { customer: { id: 'customer-stefan', name: 'Ștefan Țurcanu' }, jobs: 2, total: 640.05 },
  ],
};

/** Nobody has saved any yet. */
export const SETTINGS: ApiShopSettings = {
  openingHours: (['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'] as const).map(
    (weekday) => ({ weekday, opens: '08:00', closes: '17:00' }),
  ),
  notices: [],
  sms: { available: false, used: 0, limit: 100 },
  version: -1,
};

/** Everything is on, for customers who have agreed. */
export const SENDING: ApiShopSettings = {
  ...SETTINGS,
  notices: ['APPOINTMENT', 'INSPECTION', 'INSURANCE', 'ROAD_TAX', 'MAINTENANCE'],
  version: 4,
};

/** Somebody who gets emails. */
export const READER: Customer = {
  ...CUSTOMER,
  preferredChannel: 'EMAIL',
  smsConsentAt: undefined,
  emailConsentAt: '2026-12-01T08:00:00Z',
};

/** The email about the inspection of the car above, a month before. */
export const MESSAGE: CustomerMessage = {
  id: 'message-1',
  kind: 'INSPECTION',
  aboutOn: '2027-02-11',
  channel: 'EMAIL',
  status: 'SENT',
  vehicle: RECORD.vehicle,
  recipient: 'stefan.turcanu@posta.test',
  createdAt: '2027-01-11T22:00:00Z',
  sentAt: '2027-01-12T08:00:00Z',
};

/** One page as the API returns it. The total may be larger than what is on the page. */
export function pageOf<Item>(
  items: readonly Item[],
  { page = 0, totalItems = items.length }: { page?: number; totalItems?: number } = {},
): { items: Item[]; page: number; size: number; totalItems: number; totalPages: number } {
  return {
    items: [...items],
    page,
    size: 20,
    totalItems,
    totalPages: Math.ceil(totalItems / 20),
  };
}

const COLLEAGUE = {
  createdAt: '2026-03-02T08:00:00Z',
  updatedAt: '2026-03-02T08:00:00Z',
  version: 2,
};

export const VLAD: User = {
  ...COLLEAGUE,
  id: 'user-vlad',
  fullName: 'Vlad Stănescu',
  email: 'vlad@atelier-nord.test',
  role: 'MECHANIC',
  active: true,
};

/** The user who is signed in, as the owner sees them in the team. */
export const IOANA: User = {
  ...COLLEAGUE,
  id: 'user-ioana',
  fullName: 'Ioana Șerban',
  email: 'ioana@atelier-nord.test',
  role: 'OWNER',
  active: true,
};

export const TEAM: UserPage = pageOf<User>([
  IOANA,
  {
    ...COLLEAGUE,
    id: 'user-mihai',
    fullName: 'Mihai Rusu',
    email: 'mihai@atelier-nord.test',
    role: 'MECHANIC',
    active: false,
  },
  VLAD,
]);

/** One change of the audit log, with and without the values of a field. */
export const LOG_ENTRY: AuditEntry = {
  id: 'entry-1',
  // Half past midnight in Romania, and still the day before in UTC.
  occurredAt: '2026-12-21T22:30:00Z',
  actor: 'USER',
  user: { id: 'user-vlad', fullName: 'Vlad Stănescu' },
  action: 'UPDATED',
  subject: 'SERVICE_RECORD',
  subjectId: 'record-oil',
  changes: [
    { field: 'mileageKm', before: '142300', after: '142380' },
    { field: 'total', before: '600.00', after: '640.50' },
    { field: 'mechanicId', before: 'user-mihai', after: 'user-gone' },
    { field: 'description' },
  ],
};

export const INVITATION: InvitationPreview = {
  shopName: 'Atelier Nord',
  email: 'elena@atelier-nord.test',
  role: 'MECHANIC',
};

export const NO_VEHICLES: VehiclePage = pageOf<Vehicle>([]);
export const NO_RECORDS: ServiceRecordPage = pageOf<ServiceRecordItem>([]);

export const SHOP: Shop = {
  id: 'shop-nord',
  name: 'Atelier Nord',
  taxId: 'RO 18452093',
  phone: '0264 555 018',
  city: 'Cluj-Napoca',
  currency: 'RON',
  timeZone: 'Europe/Bucharest',
  language: 'RO',
  updatedAt: '2026-03-02T08:00:00Z',
  version: 5,
};

export const LINK: ShareLink = {
  id: 'link-1',
  vehicleId: 'vehicle-logan',
  createdAt: '2026-12-20T08:00:00Z',
  expiresAt: '2027-01-19T08:00:00Z',
};

/** What a customer sees of the vehicle and the work above. */
export const REPORT: SharedReport = {
  shop: {
    name: 'Atelier Nord',
    phone: '0264 555 018',
    email: 'contact@atelier-nord.test',
    website: 'https://atelier-nord.test',
    address: 'Str. Fabricii 12',
    city: 'Cluj-Napoca',
    logoUrl: 'http://storage.test/logo?signature=1',
  },
  vehicle: {
    licensePlate: 'CJ12STF',
    vin: 'UU1KSD0A658123456',
    brand: 'Dacia',
    model: 'Logan MCV',
    year: 2017,
    engine: '1.5 dCi',
    fuel: 'DIESEL',
  },
  jobs: [
    {
      serviceDate: '2026-12-18',
      mileageKm: 142380,
      description: 'Schimb ulei și filtre',
      warrantyNote: '12 luni la piese',
      lines: RECORD.lines,
      total: 640,
    },
    {
      serviceDate: '2025-05-02',
      mileageKm: 120100,
      description: 'Plăcuțe față',
      lines: [],
      total: 320,
    },
  ],
  currency: 'EUR',
  language: 'RO',
  expiresAt: '2027-01-19T08:00:00Z',
};
