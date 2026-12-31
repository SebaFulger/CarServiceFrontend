import { RECORD, TEMPLATE, VEHICLE } from '../../testing/records';
import { ServiceRecord, ServiceRecordPage, VehiclePage } from '../core/api/models';
import { Copy, OfflineAnswers } from './offline-answers';

const GOLF = {
  ...VEHICLE,
  id: 'vehicle-golf',
  licensePlate: 'B123KLM',
  vin: undefined,
  brand: 'Volkswagen',
  model: 'Golf',
  year: undefined,
  customer: { id: 'customer-ana', name: 'Ana Weiß', phone: '+40 744 555 666' },
  createdAt: '2026-12-02T08:00:00Z',
};
const TRAILER = {
  ...VEHICLE,
  id: 'vehicle-trailer',
  licensePlate: 'CJ99REM',
  vin: undefined,
  brand: 'Thule',
  model: 'Remorcă',
  year: 2010,
  customer: undefined,
  createdAt: '2026-11-02T08:00:00Z',
};
const BRAKES: ServiceRecord = {
  ...RECORD,
  id: 'record-brakes',
  vehicle: { id: 'vehicle-golf', licensePlate: 'B123KLM', brand: 'Volkswagen', model: 'Golf' },
  customer: GOLF.customer,
  mechanic: { id: 'user-ioana', fullName: 'Ioana Șerban' },
  serviceDate: '2026-12-20',
  description: 'Plăcuțe de frână față',
  status: 'IN_PROGRESS',
  total: 90,
};
const COPY: Copy = {
  appointments: [],
  complete: true,
  vehicles: [VEHICLE, GOLF, TRAILER],
  serviceRecords: [RECORD, BRAKES],
  jobTemplates: [TEMPLATE],
};

describe('OfflineAnswers', () => {
  const answers = new OfflineAnswers(COPY);
  const ask = (path: string, query: Record<string, string> = {}) =>
    answers.answer({ path, query: new Map(Object.entries(query)) });
  const plates = (query: Record<string, string>) =>
    (ask('/vehicles', query) as VehiclePage).items.map(({ licensePlate }) => licensePlate);
  const work = (query: Record<string, string>) =>
    (ask('/service-records', query) as ServiceRecordPage).items.map(({ id }) => id);

  it.each([
    ['a plate with spaces', 'cj 12 stf', ['CJ12STF']],
    ['a part of a plate', '123', ['B123KLM', 'CJ12STF']],
    ['a VIN', 'UU1KSD0A658123456', ['CJ12STF']],
    ['a name without its accents', 'stefan turcanu', ['CJ12STF']],
    ['a name that is written another way', 'weiss', ['B123KLM']],
    ['a phone number with the country code', '+40 744 118 203', ['CJ12STF']],
    ['a phone number without it, stored with it', '0744555666', ['B123KLM']],
    ['words in any order', 'golf ana', ['B123KLM']],
    ['nothing in particular', ' ', ['B123KLM', 'CJ12STF', 'CJ99REM']],
    ['signs without a letter', '%', []],
    ['words of two cars', 'golf dacia', []],
  ])('finds a car by %s', (_what, q, expected) => {
    expect(plates({ q })).toEqual(expected);
  });

  it('puts the newest first, and what has no value last in both directions', () => {
    expect(plates({ sort: 'LICENSE_PLATE', direction: 'ASC' })).toEqual([
      'B123KLM',
      'CJ12STF',
      'CJ99REM',
    ]);
    expect(plates({ sort: 'YEAR', direction: 'ASC' })).toEqual(['CJ99REM', 'CJ12STF', 'B123KLM']);
    expect(plates({ sort: 'YEAR', direction: 'DESC' })).toEqual(['CJ12STF', 'CJ99REM', 'B123KLM']);
  });

  it('gives one page at a time', () => {
    expect(ask('/vehicles', { page: '1', size: '2' })).toMatchObject({
      items: [{ licensePlate: 'CJ99REM' }],
      page: 1,
      size: 2,
      totalItems: 3,
      totalPages: 2,
    });
  });

  it.each([
    [{}, ['record-brakes', 'record-oil']],
    [{ vehicleId: 'vehicle-golf' }, ['record-brakes']],
    [{ customerId: 'customer-stefan' }, ['record-oil']],
    [{ mechanicId: 'user-ioana', status: 'IN_PROGRESS' }, ['record-brakes']],
    [{ from: '2026-12-19' }, ['record-brakes']],
    [{ to: '2026-12-19' }, ['record-oil']],
    [{ q: 'frana golf' }, ['record-brakes']],
    [{ q: 'cj12' }, ['record-oil']],
    [{ sort: 'TOTAL', direction: 'ASC' }, ['record-brakes', 'record-oil']],
  ])('lists the work with %j', (query, expected) => {
    expect(work(query)).toEqual(expected);
  });

  it('opens a car and a job, with its lines', () => {
    expect(ask('/vehicles/vehicle-logan')).toEqual(VEHICLE);
    expect(ask('/service-records/record-oil')).toEqual(RECORD);
    expect((ask('/service-records') as ServiceRecordPage).items[0]).not.toHaveProperty('lines', []);
  });

  it('searches everything as one types', () => {
    expect(ask('/search', { q: 'weiss' })).toEqual({
      customers: [GOLF.customer],
      vehicles: [
        {
          id: 'vehicle-golf',
          licensePlate: 'B123KLM',
          brand: 'Volkswagen',
          model: 'Golf',
          customerName: 'Ana Weiß',
        },
      ],
      serviceRecords: [],
    });
    expect(ask('/search', { q: 'placute' })).toMatchObject({
      serviceRecords: [{ id: 'record-brakes', serviceDate: '2026-12-20' }],
    });
  });

  it.each([
    '/customers',
    '/vehicles/unknown',
    '/job-templates/template-oil',
    '/users/me',
    '/vehicles/vehicle-logan/report.pdf',
  ])('does not know about %s', (path) => {
    expect(ask(path)).toBeUndefined();
  });

  it('lists the templates', () => {
    expect(ask('/job-templates', { page: '0', size: '100' })).toMatchObject({ items: [TEMPLATE] });
  });

  it('finds a car among 5,000 in far less than a second', () => {
    const many = Array.from({ length: 5000 }, (_none, index) => ({
      ...VEHICLE,
      id: `vehicle-${index}`,
      licensePlate: `CJ${String(index).padStart(5, '0')}`,
    }));
    const start = performance.now();
    const large = new OfflineAnswers({ ...COPY, vehicles: many });
    const found = large.answer({ path: '/vehicles', query: new Map([['q', '04711']]) });
    expect(found).toMatchObject({ totalItems: 1 });
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
