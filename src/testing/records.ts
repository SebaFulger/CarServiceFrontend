import { ServiceRecord, ServiceRecordPage, Vehicle, VehiclePage } from '../app/core/api/models';

export const VEHICLE: Vehicle = {
  id: 'vehicle-logan',
  licensePlate: 'CJ12STF',
  vin: 'UU1KSD0A658123456',
  brand: 'Dacia',
  model: 'Logan MCV',
  year: 2017,
  customerName: 'Ștefan Țurcanu',
  customerPhone: '0744 118 203',
  createdAt: '2026-12-01T08:00:00Z',
  updatedAt: '2026-12-01T08:00:00Z',
  version: 3,
};

export const RECORD: ServiceRecord = {
  id: 'record-oil',
  vehicle: { id: 'vehicle-logan', licensePlate: 'CJ12STF', brand: 'Dacia', model: 'Logan MCV' },
  mechanic: { id: 'user-vlad', fullName: 'Vlad Stănescu' },
  serviceDate: '2026-12-18',
  mileageKm: 142380,
  description: 'Schimb ulei și filtre',
  total: 640,
  createdAt: '2026-12-18T10:00:00Z',
  updatedAt: '2026-12-18T10:00:00Z',
  version: 1,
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

export const NO_VEHICLES: VehiclePage = pageOf<Vehicle>([]);
export const NO_RECORDS: ServiceRecordPage = pageOf<ServiceRecord>([]);
