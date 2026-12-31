import {
  Appointment,
  Calendar,
  CurrentUser,
  CustomerSummary,
  JobTemplatePage,
  MechanicSummary,
  SearchResults,
  ServiceRecord,
  ServiceRecordPage,
  Vehicle,
  VehiclePage,
} from '../core/api/models';
import { components } from '../core/api/schema';
import { addDays } from '../core/i18n/days';
import { finder, phoneKey, searchKey } from './copy-search';
import { startedWith } from './planned-work';

export type Copy = components['schemas']['OfflineCopy'];

/** As it lies on the phone. An app from before there were appointments has written neither them nor the day. */
export type KeptCopy = Omit<Copy, 'appointments'> &
  Partial<Pick<Copy, 'appointments'>> & {
    /** The day on which the server has made it, on the clock of the shop. */
    readonly day?: string;
  };

/** What a page asks for, as it stands in the address of the request. */
export interface Question {
  /** Without the part that all addresses of the API have. */
  readonly path: string;
  readonly query: ReadonlyMap<string, string>;
}

const PAGE_SIZE = 20;
const OF_EACH = 5;
/** Those of the day of the copy and of the next three. */
const DAYS_OF_APPOINTMENTS = 4;
const MOST_APPOINTMENTS = 200;
const ROMANIAN = new Intl.Collator('ro');

interface Known<Item> {
  readonly item: Item;
  readonly texts: readonly string[];
}

/**
 * Answers from the copy what a page asks the server for: the same shapes, filters, order and pages. It is made once for
 * a copy, because writing 5,000 vehicles in a way that can be searched takes longer than searching them.
 */
export class OfflineAnswers {
  private readonly vehicles: readonly Known<Vehicle>[];
  private readonly vehiclesById: ReadonlyMap<string, Known<Vehicle>>;
  private readonly work: readonly Known<ServiceRecord>[];

  /** @param me Whose phone it is. */
  constructor(
    readonly copy: KeptCopy,
    private readonly me: CurrentUser,
  ) {
    this.vehicles = copy.vehicles.map((item) => ({ item, texts: textsOfVehicle(item) }));
    this.vehiclesById = new Map(this.vehicles.map((known) => [known.item.id, known]));
    this.work = copy.serviceRecords.map((item) => ({ item, texts: this.textsOfWork(item) }));
  }

  /** Nothing if the copy cannot say. The page then needs a signal. */
  answer({ path, query }: Question): object | undefined {
    const [kind, id, more] = path.slice(1).split('/') as [string, string?, string?];
    if (more !== undefined) {
      return undefined;
    }
    switch (kind) {
      case 'vehicles':
        return id === undefined ? this.listVehicles(query) : this.vehiclesById.get(id)?.item;
      case 'service-records':
        return id === undefined ? this.listWork(query) : this.job(id);
      case 'job-templates':
        return id === undefined ? this.listTemplates(query) : undefined;
      case 'appointments':
        return id === undefined
          ? this.calendar(query)
          : this.copy.appointments?.find((appointment) => appointment.id === id);
      case 'search':
        return this.search(query.get('q') ?? '');
      default:
        return undefined;
    }
  }

  job(id: string): ServiceRecord | undefined {
    return this.copy.serviceRecords.find((record) => record.id === id);
  }

  /** Colleagues are known by the jobs they have done. */
  mechanicName(id: string): string | undefined {
    return this.copy.serviceRecords.find(({ mechanic }) => mechanic.id === id)?.mechanic.fullName;
  }

  vehicle(id: string): Vehicle | undefined {
    return this.vehiclesById.get(id)?.item;
  }

  /** The same with a job that the server has just made from an appointment. */
  withStarted(job: ServiceRecord, appointmentId: string): OfflineAnswers {
    const { serviceRecords, appointments } = this.copy;
    const copy = {
      ...this.copy,
      serviceRecords: [job, ...serviceRecords.filter(({ id }) => id !== job.id)],
      appointments: appointments?.map((appointment) =>
        appointment.id === appointmentId ? startedWith(appointment, job) : appointment,
      ),
    };
    return new OfflineAnswers(copy, this.me);
  }

  /**
   * Nothing for days that are not all in the copy: an empty one would pass for a day without appointments. It knows
   * nobody's days off, and of the team only those who have something to do.
   */
  private calendar(query: Question['query']): Calendar | undefined {
    const { appointments, day, complete } = this.copy;
    const [from, to] = [query.get('from'), query.get('to')];
    if (
      appointments === undefined ||
      day === undefined ||
      from === undefined ||
      to === undefined ||
      from < day ||
      to > addDays(day, DAYS_OF_APPOINTMENTS - 1)
    ) {
      return undefined;
    }
    const wanted = (name: string, id: string | undefined) =>
      !query.has(name) || query.get(name) === id;
    return {
      complete: complete || appointments.length < MOST_APPOINTMENTS,
      appointments: appointments.filter(
        (entry) =>
          entry.day >= from &&
          entry.day <= to &&
          wanted('mechanicId', entry.mechanic?.id) &&
          wanted('vehicleId', entry.vehicle?.id),
      ),
      timeOff: [],
      mechanics: this.mechanicsOf(appointments),
    };
  }

  private mechanicsOf(appointments: readonly Appointment[]): MechanicSummary[] {
    const { id, fullName, role } = this.me;
    const people = [
      ...(role === 'READ_ONLY' ? [] : [{ id, fullName }]),
      ...appointments.flatMap(({ mechanic }) => mechanic ?? []),
    ];
    return [...new Map(people.map((person) => [person.id, person])).values()].sort((one, other) =>
      ROMANIAN.compare(one.fullName, other.fullName),
    );
  }

  private listVehicles(query: Question['query']): VehiclePage {
    const customerId = query.get('customerId');
    const found = search(this.vehicles, query.get('q')).filter(
      ({ customer }) => customerId === undefined || customer?.id === customerId,
    );
    return pageOf(sorted(found, vehicleOrder(query.get('sort')), query), query);
  }

  private listWork(query: Question['query']): ServiceRecordPage {
    const matches = workFilter(query);
    const found = search(this.work, query.get('q')).filter(matches);
    const page = pageOf(sorted(found, workOrder(query.get('sort')), query), query);
    return { ...page, items: page.items.map(withoutLines) };
  }

  private listTemplates(query: Question['query']): JobTemplatePage {
    return pageOf(this.copy.jobTemplates, query);
  }

  private search(typed: string): SearchResults {
    const finds = finder(typed);
    const customers = new Map<string, CustomerSummary>();
    for (const { item } of this.vehicles) {
      const { customer } = item;
      if (customer !== undefined && finds(...textsOfCustomer(customer))) {
        customers.set(customer.id, customer);
      }
    }
    return {
      customers: [...customers.values()]
        .sort((one, other) => ROMANIAN.compare(one.name, other.name))
        .slice(0, OF_EACH),
      vehicles: sorted(search(this.vehicles, typed), vehicleOrder(undefined), new Map())
        .slice(0, OF_EACH)
        .map(({ id, licensePlate, brand, model, customer }) => ({
          id,
          licensePlate,
          brand,
          model,
          customerName: customer?.name,
        })),
      serviceRecords: sorted(
        this.copy.serviceRecords.filter(({ description }) => finds(searchKey(description))),
        workOrder(undefined),
        new Map(),
      )
        .slice(0, OF_EACH)
        .map(({ id, vehicle, serviceDate, description }) => ({
          id,
          vehicle,
          serviceDate,
          description,
        })),
    };
  }

  private textsOfWork({ vehicle, customer, description }: ServiceRecord): string[] {
    const known = this.vehiclesById.get(vehicle.id)?.texts ?? [
      searchKey(`${vehicle.licensePlate} ${vehicle.brand} ${vehicle.model}`),
    ];
    return [
      searchKey(description),
      ...known,
      ...(customer === undefined ? [] : textsOfCustomer(customer)),
    ];
  }
}

/** Whether a job belongs to a list with these filters. */
export function workFilter(query: Question['query']): (record: ServiceRecord) => boolean {
  const wanted = (name: string, value: string | undefined) =>
    !query.has(name) || query.get(name) === value;
  const from = query.get('from');
  const to = query.get('to');
  return ({ vehicle, customer, mechanic, status, serviceDate }) =>
    wanted('vehicleId', vehicle.id) &&
    wanted('customerId', customer?.id) &&
    wanted('mechanicId', mechanic.id) &&
    wanted('status', status) &&
    (from === undefined || serviceDate >= from) &&
    (to === undefined || serviceDate <= to);
}

export function withoutLines(record: ServiceRecord): ServiceRecordPage['items'][number] {
  const item = { ...record, lines: undefined };
  return item;
}

function textsOfVehicle({ licensePlate, vin, brand, model, customer }: Vehicle): string[] {
  return [
    searchKey([licensePlate, vin ?? '', brand, model].join(' ')),
    ...(customer === undefined ? [] : textsOfCustomer(customer)),
  ];
}

/** The copy has no emails, so nobody is found by theirs. */
function textsOfCustomer({ name, phone }: CustomerSummary): string[] {
  return [searchKey(`${name} ${phone === undefined ? '' : phoneKey(phone)}`)];
}

function search<Item>(known: readonly Known<Item>[], typed: string | undefined): Item[] {
  const all = typed === undefined || typed.trim() === '';
  const finds = finder(typed ?? '');
  return known.filter(({ texts }) => all || finds(...texts)).map(({ item }) => item);
}

type Value = string | number | undefined;

function vehicleOrder(sort: string | undefined): (vehicle: Vehicle) => Value {
  switch (sort) {
    case 'LICENSE_PLATE':
      return ({ licensePlate }) => licensePlate;
    case 'BRAND':
      return ({ brand }) => brand;
    case 'YEAR':
      return ({ year }) => year;
    case 'CUSTOMER_NAME':
      return ({ customer }) => customer?.name;
    default:
      return ({ createdAt }) => createdAt;
  }
}

function workOrder(sort: string | undefined): (record: ServiceRecord) => Value {
  switch (sort) {
    case 'MILEAGE_KM':
      return ({ mileageKm }) => mileageKm;
    case 'TOTAL':
      return ({ total }) => total;
    default:
      return ({ serviceDate }) => serviceDate;
  }
}

/** Newest first unless something else is asked for. What has no value comes last either way, as in the database. */
function sorted<Item extends { readonly id: string }>(
  items: readonly Item[],
  valueOf: (item: Item) => Value,
  query: Question['query'],
): Item[] {
  const turn = query.get('direction') === 'ASC' ? 1 : -1;
  return [...items].sort((one, other) => {
    const [a, b] = [valueOf(one), valueOf(other)];
    if (a === undefined || b === undefined) {
      return Number(a === undefined) - Number(b === undefined);
    }
    return turn * (compare(a, b) || compare(one.id, other.id));
  });
}

function compare(a: string | number, b: string | number): number {
  return typeof a === 'number' && typeof b === 'number'
    ? a - b
    : ROMANIAN.compare(String(a), String(b));
}

function pageOf<Item>(all: readonly Item[], query: Question['query']) {
  const page = Number(query.get('page') ?? 0);
  const size = Number(query.get('size') ?? PAGE_SIZE);
  return {
    items: all.slice(page * size, (page + 1) * size),
    page,
    size,
    totalItems: all.length,
    totalPages: Math.ceil(all.length / size),
  };
}
