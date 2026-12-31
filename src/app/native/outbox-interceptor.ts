import {
  HttpErrorResponse,
  HttpEvent,
  HttpInterceptorFn,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, defer, map, Observable, of, switchMap, throwError } from 'rxjs';
import { apiUrl } from '../core/api/api-url';
import {
  Appointment,
  Attachment,
  AttachmentPage,
  Calendar,
  CreateServiceRecordRequest,
  NewAttachment,
  ServiceRecord,
  ServiceRecordPage,
  UpdateServiceRecordRequest,
  Vehicle,
  VehiclePage,
  VehicleSummary,
} from '../core/api/models';
import { isConnectionProblem, toProblem } from '../core/api/problem';
import { Work } from '../core/api/work';
import { SHOWN } from '../core/device/outbox';
import { finder, searchKey } from './copy-search';
import { FROM_OUTBOX } from './from-outbox';
import { withoutLines, workFilter } from './offline-answers';
import { JobInQueue } from './outbox-rules';
import { PhoneCopy } from './phone-copy';
import { PhoneOutbox } from './phone-outbox';
import { entryOf, isWaitingId } from './waiting-work';

const ID = /waiting-[0-9a-f-]{36}/;

/** What pages have loaded a moment ago. */
@Injectable({ providedIn: 'root' })
export class Seen {
  /** The job as the server had it, by the one that a page has got: that has what waits here in it. */
  readonly before = new WeakMap<ServiceRecord, ServiceRecord>();
  readonly vehicles = new Map<string, VehicleSummary>();
}

/**
 * Puts what waits on this phone between the pages and the server (ADR 0017). Jobs and photos that are saved go through the
 * queue, and whoever asks for them gets the server's answer with what waits in it. So no page has to know whether there
 * is a signal.
 */
export const outboxInterceptor: HttpInterceptorFn = (request, next) => {
  if (request.context.get(FROM_OUTBOX) || !request.url.startsWith(apiUrl('/'))) {
    return next(request);
  }
  const outbox = inject(PhoneOutbox);
  const seen = inject(Seen);
  const copy = inject(PhoneCopy);
  // A job that has arrived is known to the server by another name.
  const real = translated(request, outbox);
  const path = real.url.slice(apiUrl('').length);
  const [, kind, id, more] = path.split('/') as [string, string, string?, string?];
  const go = () => next(real);

  if (kind === 'service-records' && more === undefined) {
    switch (real.method) {
      case 'POST': {
        const body = real.body as CreateServiceRecordRequest;
        return defer(() => outbox.create(keyOf(real), body, vehicleOf(body.vehicleId, seen, copy)));
      }
      case 'PUT':
        return saveChange(real, id ?? '', { outbox, seen, go });
      case 'DELETE':
        return isWaitingId(id ?? '') ? giveUp(id ?? '', outbox) : go();
      case 'GET':
        return id === undefined
          ? defer(() => outbox.settled()).pipe(
              switchMap(go),
              map(changed<ServiceRecordPage>((page) => listed(page, real, outbox))),
            )
          : defer(() => outbox.settled()).pipe(
              // It may have arrived meanwhile.
              switchMap(() =>
                oneJob(outbox.realId(id), {
                  outbox,
                  seen,
                  go: () => next(translated(request, outbox)),
                }),
              ),
            );
    }
  }
  if (kind === 'appointments' && real.method === 'GET') {
    return defer(() => outbox.settled()).pipe(
      switchMap(go),
      map(
        id === undefined
          ? changed<Calendar>((calendar) => ({
              ...calendar,
              appointments: calendar.appointments.map((entry) => outbox.withWork(entry)),
            }))
          : changed<Appointment>((appointment) => outbox.withWork(appointment)),
      ),
    );
  }
  if (path === '/uploads/attachments' && real.method === 'POST') {
    return addPhoto(real, { outbox, seen, copy });
  }
  if (kind === 'attachments' && real.method === 'GET' && id === undefined) {
    return listPhotos(real, { outbox, go });
  }
  if (kind === 'attachments' && real.method === 'DELETE' && isWaitingId(id ?? '')) {
    return giveUp(id ?? '', outbox);
  }
  if (real.urlWithParams.search(ID) >= 0) {
    // A PDF or a link for a job that the server does not know yet.
    return throwError(needsSignal);
  }
  if (kind === 'vehicles' && real.method !== 'DELETE') {
    return go().pipe(
      map((event) => {
        if (event instanceof HttpResponse) {
          remember(event.body as Vehicle | VehiclePage | null, seen);
        }
        return event;
      }),
    );
  }
  return go();
};

interface Parts {
  readonly outbox: PhoneOutbox;
  readonly seen: Seen;
  readonly copy: PhoneCopy;
  readonly go: () => Observable<HttpEvent<unknown>>;
}

function saveChange(
  request: HttpRequest<unknown>,
  id: string,
  { outbox, seen, go }: Omit<Parts, 'copy'>,
): Observable<HttpEvent<unknown>> {
  const work: Work = request.body as UpdateServiceRecordRequest;
  const shown = request.context.get(SHOWN);
  if (shown === undefined) {
    // Without the job as it was, nobody could put two changes together.
    return go();
  }
  return defer(() =>
    outbox.change(keyOf(request), id, work, { shown, before: seen.before.get(shown) }),
  );
}

/** The id of a waiting job or photo is that of its entry. */
function giveUp(id: string, outbox: PhoneOutbox): Observable<HttpEvent<unknown>> {
  return defer(() => outbox.giveUp(entryOf(id))).pipe(
    switchMap((isGone) =>
      isGone ? of(new HttpResponse({ status: 204 })) : throwError(needsSignal),
    ),
  );
}

function oneJob(
  id: string,
  { outbox, seen, go }: Pick<Parts, 'outbox' | 'seen' | 'go'>,
): Observable<HttpEvent<unknown>> {
  const waiting = outbox.workFor(id);
  if (isWaitingId(id)) {
    if (waiting === undefined) {
      return throwError(() => notFound());
    }
    const { shown } = waiting;
    return of(new HttpResponse({ status: 200, body: shown }));
  }
  return go().pipe(
    map(
      changed<ServiceRecord>((record) => {
        const shown = outbox.withWaiting(record);
        seen.before.set(shown, record);
        return shown;
      }),
    ),
  );
}

/**
 * Changed jobs in their places, and new ones on top of the first page. What was changed here decides to which list a job
 * belongs: one that is finished is not among the open ones any more, although the server has yet to hear of it.
 */
function listed(
  page: ServiceRecordPage,
  { params }: HttpRequest<unknown>,
  outbox: PhoneOutbox,
): ServiceRecordPage {
  const query = new Map(params.keys().map((key) => [key, params.get(key) ?? '']));
  const typed = query.get('q') ?? '';
  const finds = finder(typed);
  const fits = workFilter(query);
  const matches = ({ description, vehicle, customer }: ServiceRecord) =>
    typed.trim() === '' ||
    finds(
      searchKey(description),
      searchKey(`${vehicle.licensePlate} ${vehicle.brand} ${vehicle.model}`),
      searchKey(customer?.name ?? ''),
    );
  const jobs = outbox.waitingJobs();
  const waiting = jobs.filter(({ shown }) => matches(shown));
  const wasListed = ({ before }: JobInQueue) => before !== undefined && fits(before);
  const fresh = waiting
    .filter((job) => fits(job.shown) && !wasListed(job))
    .map(({ shown }) => shown)
    .reverse();
  const gone = waiting.filter((job) => wasListed(job) && !fits(job.shown)).length;
  const idsOf = (records: ServiceRecord[]) => new Set(records.map(({ id }) => outbox.realId(id)));
  const onTop = idsOf(fresh);
  const changedHere = idsOf(jobs.map(({ shown }) => shown));
  const items = page.items
    // The server may have heard of it already, and only its answer is missing.
    .filter(({ id }) => !onTop.has(id))
    .map((item) => outbox.withWaiting({ ...item, jobTemplates: [], lines: [] }))
    .filter((record) => !changedHere.has(record.id) || fits(record))
    .map(withoutLines);
  return {
    ...page,
    items: page.page === 0 ? [...fresh.map(withoutLines), ...items] : items,
    totalItems: Math.max(items.length, page.totalItems - gone) + fresh.length,
  };
}

function addPhoto(
  request: HttpRequest<unknown>,
  { outbox, seen, copy }: Pick<Parts, 'outbox' | 'seen' | 'copy'>,
): Observable<HttpEvent<unknown>> {
  const { params } = request;
  const vehicleId = params.get('vehicleId') ?? '';
  const about: NewAttachment = {
    vehicleId,
    serviceRecordId: params.get('serviceRecordId') ?? undefined,
    kind: (params.get('kind') ?? undefined) as NewAttachment['kind'],
    fileName: params.get('fileName') ?? '',
  };
  return new Observable<HttpEvent<unknown>>((observer) => {
    vehicleOf(vehicleId, seen, copy)
      .then((vehicle) =>
        outbox.addPhoto(keyOf(request), about, request.body as Blob, vehicle, (event) => {
          observer.next(event);
        }),
      )
      .then(
        (response) => {
          observer.next(response);
          observer.complete();
        },
        (error: unknown) => {
          observer.error(error);
        },
      );
  });
}

function listPhotos(
  { params }: HttpRequest<unknown>,
  { outbox, go }: Pick<Parts, 'outbox' | 'go'>,
): Observable<HttpEvent<unknown>> {
  const recordId = params.get('serviceRecordId') ?? undefined;
  const isFirstPage = (params.get('page') ?? '0') === '0';
  const waiting = defer(() => outbox.photosFor(params.get('vehicleId') ?? '', recordId));
  return waiting.pipe(
    switchMap((photos) => {
      if (recordId !== undefined && isWaitingId(recordId)) {
        return of(new HttpResponse({ status: 200, body: pageOf(photos) }));
      }
      return go().pipe(
        map(
          changed<AttachmentPage>((page) => ({
            ...page,
            items: isFirstPage ? [...photos, ...page.items] : page.items,
            totalItems: page.totalItems + photos.length,
          })),
        ),
        catchError((error: unknown) =>
          photos.length > 0 && isConnectionProblem(toProblem(error))
            ? of(new HttpResponse({ status: 200, body: pageOf(photos) }))
            : throwError(() => error),
        ),
      );
    }),
  );
}

function pageOf(items: Attachment[]): AttachmentPage {
  return { items, page: 0, size: items.length, totalItems: items.length, totalPages: 1 };
}

/** Everything a page asks for uses the ids of this phone, also after the job has arrived. */
function translated(request: HttpRequest<unknown>, outbox: PhoneOutbox): HttpRequest<unknown> {
  if (request.urlWithParams.search(ID) < 0) {
    return request;
  }
  const url = request.url.replace(ID, (id) => outbox.realId(id));
  const params = request.params
    .keys()
    .reduce(
      (so, name) => so.set(name, outbox.realId(request.params.get(name) ?? '')),
      request.params,
    );
  return request.clone({ url, params });
}

function changed<Body>(change: (body: Body) => Body) {
  return (event: HttpEvent<unknown>): HttpEvent<unknown> =>
    event instanceof HttpResponse && event.body !== null
      ? event.clone({ body: change(event.body as Body) })
      : event;
}

async function vehicleOf(id: string, seen: Seen, copy: PhoneCopy): Promise<VehicleSummary> {
  return (
    seen.vehicles.get(id) ??
    (await copy.current())?.vehicle(id) ?? { id, licensePlate: '', brand: '', model: '' }
  );
}

function remember(body: Vehicle | VehiclePage | null, seen: Seen): void {
  const vehicles = body === null ? [] : 'items' in body ? body.items : [body];
  for (const { id, licensePlate, brand, model } of vehicles) {
    seen.vehicles.set(id, { id, licensePlate, brand, model });
  }
}

function keyOf({ headers }: HttpRequest<unknown>): string {
  return headers.get('Idempotency-Key') ?? '';
}

/** Only the server can say more, if at all. */
const needsSignal = () => new HttpErrorResponse({ status: 0 });

const notFound = () =>
  new HttpErrorResponse({
    status: 404,
    error: { code: 'SERVICE_RECORD_NOT_FOUND', fieldErrors: [] },
  });
