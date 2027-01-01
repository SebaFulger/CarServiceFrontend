import {
  HttpErrorResponse,
  HttpEvent,
  HttpHeaders,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { defer, firstValueFrom, Observable, of, throwError } from 'rxjs';
import {
  Appointment,
  Attachment,
  CreateServiceRecordRequest,
  CurrentUser,
  ServiceRecord,
  UpdateServiceRecordRequest,
} from '../app/core/api/models';
import { RECORD, VEHICLE } from './records';

const NAMES: Readonly<Record<string, string>> = {
  'user-vlad': 'Vlad Stănescu',
  'user-ioana': 'Ioana Șerban',
  'user-dan': 'Dan Pop',
};

/** How long it remembers a key. */
const KEPT_MS = 30 * 24 * 60 * 60_000;
/** Less than any car here has. */
const LEAST_KM = 1000;
const FINISHED: readonly string[] = ['DONE', 'INVOICED'];

interface FakeSession {
  readonly user: CurrentUser;
  open: boolean;
}

/**
 * Stands in for the jobs, photos and sessions of the API, with what the queue of a phone relies on: versions, keys that
 * make a repeated request harmless, and refusals that leave the key unused. It can be out of reach, its answers can get
 * lost after the work is done, and it can take its time.
 */
export class FakeWorkServer {
  readonly records = new Map<string, ServiceRecord>();
  readonly photos: Attachment[] = [];
  readonly appointments = new Map<string, Appointment>();
  /** The appointments that new jobs have named, by the ids of the jobs. */
  readonly begunFrom = new Map<string, string>();
  /** What has arrived, in this order. */
  readonly log: string[] = [];
  private readonly keys = new Map<string, { readonly id: string; readonly at: number }>();
  private jobs = 0;
  private readonly sent: { method: string; key: string }[] = [];
  private readonly sessions = new Map<string, FakeSession>();
  private readonly people = new Map<string, CurrentUser>();
  private signedIn = 0;
  /** What each car has shown last. Only for tests that are about it: then nothing may have less than the one before. */
  odometers?: Map<string, number>;
  reachable = true;
  /** What time it is there. */
  now = () => Date.now();
  /** Copies for places without a signal do not get through, as when a large answer is on its way for too long. */
  sendsCopies = true;
  /** Decides for each answer whether it gets lost on its way back. */
  loses: () => boolean = () => false;
  /** Decides whether it refuses, with what. Without a code it was not the API that did. */
  refuses: (
    request: HttpRequest<unknown>,
  ) => { status: number; code?: string; retryAfterSeconds?: number } | undefined = () => undefined;

  /** Keeps a request until this is over, on its way there or back. */
  delays: (way: 'there' | 'back', request: HttpRequest<unknown>) => Promise<void> | undefined =
    () => undefined;

  /** Hears of every job that is made or changed, and of every photo, with who has sent it. */
  changed: (before: ServiceRecord | undefined, after: ServiceRecord, who: string) => void = () =>
    undefined;
  added: (photo: Attachment, who: string) => void = () => undefined;
  private sender = 'browser';
  private isOwner = true;

  readonly answer = (request: HttpRequest<unknown>): Observable<HttpEvent<unknown>> => {
    const there = this.delays('there', request);
    if (there !== undefined) {
      return defer(() => there.then(() => firstValueFrom(this.answerNow(request))));
    }
    return this.answerNow(request);
  };

  private answerNow(request: HttpRequest<unknown>): Observable<HttpEvent<unknown>> {
    if (!this.reachable) {
      return this.lost();
    }
    const path = request.url.replace('/api/v1', '');
    const answer = path.startsWith('/auth/')
      ? this.signIn(request, path)
      : this.serve(request, path);
    const back = this.delays('back', request);
    return back === undefined ? answer : defer(() => back.then(() => firstValueFrom(answer)));
  }

  /** Whoever has an account here. */
  know(user: CurrentUser): void {
    this.people.set(user.email, user);
  }

  /** Another password, for one. */
  endSessionsOf(userId: string): void {
    for (const session of this.sessions.values()) {
      session.open &&= session.user.id !== userId;
    }
  }

  private signIn({ body }: HttpRequest<unknown>, path: string): Observable<HttpEvent<unknown>> {
    const { email, refreshToken } = body as { email?: string; refreshToken?: string };
    const id = refreshToken?.replace('refresh ', '') ?? String(++this.signedIn);
    const user = this.people.get(email ?? '');
    if (user !== undefined) {
      this.sessions.set(id, { user, open: true });
    }
    const session = this.sessions.get(id);
    if (path.endsWith('/logout')) {
      this.sessions.delete(id);
      return of(new HttpResponse({ status: 204 }));
    }
    if (session?.open !== true) {
      return throwError(() => refused(401, 'SESSION_ENDED'));
    }
    return this.loses()
      ? this.lost()
      : of(
          new HttpResponse({
            status: 200,
            headers: this.date(),
            body: {
              accessToken: `access ${id}`,
              refreshToken: `refresh ${id}`,
              expiresInSeconds: 900,
              user: session.user,
            },
          }),
        );
  }

  private serve(request: HttpRequest<unknown>, path: string): Observable<HttpEvent<unknown>> {
    const token = request.headers.get('Authorization')?.replace('Bearer access ', '') ?? '';
    const session = this.sessions.get(token);
    if (session?.open !== true) {
      return throwError(() => refused(401, 'UNAUTHENTICATED'));
    }
    this.sender = session.user.id;
    this.isOwner = session.user.role === 'OWNER';
    if (path === '/users/me' || path === '/offline-copy') {
      // Not what this server is about.
      const body =
        path === '/users/me'
          ? session.user
          : {
              complete: true,
              vehicles: [VEHICLE],
              serviceRecords: this.jobsForPhones(),
              jobTemplates: [],
              appointments: [...this.appointments.values()],
            };
      return this.loses() || (path === '/offline-copy' && !this.sendsCopies)
        ? this.lost()
        : of(new HttpResponse({ status: 200, headers: this.date(), body }));
    }
    this.log.push(`${request.method} ${path}`);
    this.sent.push({
      method: request.method,
      key: request.headers.get('Idempotency-Key') ?? '',
    });
    const refusal = this.refuses(request);
    const response =
      refusal === undefined
        ? this.work(request, path)
        : new HttpErrorResponse({
            status: refusal.status,
            error: refusal.code === undefined ? '<html>' : { code: refusal.code, fieldErrors: [] },
            headers: new HttpHeaders(
              refusal.retryAfterSeconds === undefined
                ? {}
                : { 'Retry-After': String(refusal.retryAfterSeconds) },
            ),
          });
    if (this.loses()) {
      return this.lost();
    }
    return response instanceof HttpResponse ? of(response) : throwError(() => response);
  }

  /** Saves a change as the web app does, which has just loaded the job. */
  changeByColleague(id: string, change: Partial<UpdateServiceRecordRequest>): void {
    const record = this.records.get(id);
    if (record !== undefined) {
      this.sender = 'browser';
      this.store({ ...this.toBody(record), ...change }, record);
    }
  }

  /** With which keys it was asked, in this order. */
  keysOf(method: string): string[] {
    return this.sent.filter((request) => request.method === method).map(({ key }) => key);
  }

  /** Somebody deletes a job. Its appointment stays, and another job can come of it. */
  delete(id: string): void {
    this.records.delete(id);
    for (const appointment of this.appointments.values()) {
      if (appointment.serviceRecordId === id) {
        this.appointments.set(appointment.id, { ...appointment, serviceRecordId: undefined });
      }
    }
  }

  add(record: Partial<ServiceRecord> = {}): ServiceRecord {
    const added = { ...RECORD, ...record };
    this.records.set(added.id, added);
    return added;
  }

  private work(request: HttpRequest<unknown>, path: string) {
    const [, kind, id] = path.split('/') as [string, string, string?];
    const key = request.headers.get('Idempotency-Key');
    const made = this.madeWith(key);
    if (path === '/uploads/attachments') {
      const existing = this.photos.find((photo) => photo.id === made);
      return this.keep(key, existing ?? this.photo(request), 201);
    }
    if (kind === 'appointments' && request.method === 'GET') {
      return this.calendar(id);
    }
    if (kind !== 'service-records') {
      return refused(404, 'NOT_FOUND');
    }
    if (request.method === 'POST') {
      const body = request.body as CreateServiceRecordRequest;
      const existing = this.records.get(made ?? '');
      if (existing === undefined && made !== undefined) {
        return refused(404, 'SERVICE_RECORD_NOT_FOUND');
      }
      return existing === undefined && this.isTooLittle(body.vehicleId, body.mileageKm)
        ? refused(409, 'MILEAGE_CONFLICT')
        : this.keep(key, existing ?? this.store(body), 201);
    }
    if (id === undefined) {
      return new HttpResponse({ status: 200, body: this.page(request) });
    }
    const record = this.records.get(id);
    if (record === undefined) {
      return refused(404, 'SERVICE_RECORD_NOT_FOUND');
    }
    if (request.method === 'GET') {
      return new HttpResponse({ status: 200, body: record });
    }
    const body = request.body as UpdateServiceRecordRequest;
    if (made !== undefined) {
      return new HttpResponse({ status: 200, body: record });
    }
    if (body.version !== record.version) {
      return refused(409, 'STALE_VERSION');
    }
    if (!this.isOwner && [record.status, body.status].includes('INVOICED')) {
      return refused(403, 'FORBIDDEN');
    }
    return body.mileageKm !== record.mileageKm &&
      this.isTooLittle(record.vehicle.id, body.mileageKm)
      ? refused(409, 'MILEAGE_CONFLICT')
      : this.keep(key, this.store(body, record), 200);
  }

  /** One appointment, or all of them, whatever is asked for. */
  private calendar(id: string | undefined) {
    const appointment = this.appointments.get(id ?? '');
    if (id !== undefined && appointment === undefined) {
      return refused(404, 'APPOINTMENT_NOT_FOUND');
    }
    const appointments = [...this.appointments.values()];
    return new HttpResponse({
      status: 200,
      body: appointment ?? { complete: true, appointments, timeOff: [], mechanics: [] },
    });
  }

  /** A job is saved whatever has become of its appointment. */
  private begin(appointmentId: string, { id, vehicle, status }: ServiceRecord): void {
    this.begunFrom.set(id, appointmentId);
    const appointment = this.appointments.get(appointmentId);
    if (appointment !== undefined && [undefined, vehicle.id].includes(appointment.vehicle?.id)) {
      const isConfirmed = appointment.status === 'CONFIRMED';
      this.appointments.set(appointmentId, {
        ...appointment,
        vehicle,
        serviceRecordId: id,
        status: FINISHED.includes(status) ? 'DONE' : isConfirmed ? 'IN_SHOP' : appointment.status,
      });
    }
  }

  private finish(recordId: string): void {
    for (const appointment of this.appointments.values()) {
      if (appointment.serviceRecordId === recordId) {
        this.appointments.set(appointment.id, { ...appointment, status: 'DONE' });
      }
    }
  }

  /** What a phone may keep for places without a signal. */
  jobsForPhones: () => ServiceRecord[] = () => [];

  private date(): HttpHeaders {
    return new HttpHeaders({ Date: new Date(this.now()).toUTCString() });
  }

  /** All of them, whatever is asked for. */
  private page({ params }: HttpRequest<unknown>) {
    const items = [...this.records.values()];
    const page = Number(params.get('page') ?? 0);
    return { items, page, size: 20, totalItems: items.length, totalPages: 1 };
  }

  /** All work is of the same day here. */
  private isTooLittle(vehicleId: string, kilometres: number): boolean {
    return kilometres < (this.odometers?.get(vehicleId) ?? LEAST_KM);
  }

  private keep(key: string | null, body: { readonly id: string }, status: number) {
    // A repeat does not extend it.
    if (key !== null && this.madeWith(key) === undefined) {
      this.keys.set(key, { id: body.id, at: this.now() });
    }
    return new HttpResponse({ status, body });
  }

  private madeWith(key: string | null): string | undefined {
    const kept = this.keys.get(key ?? '');
    return kept !== undefined && this.now() - kept.at < KEPT_MS ? kept.id : undefined;
  }

  private store(
    body: Partial<Pick<CreateServiceRecordRequest, 'vehicleId'>> &
      Omit<CreateServiceRecordRequest, 'vehicleId'> & { readonly version?: number },
    before?: ServiceRecord,
  ): ServiceRecord {
    const { mechanicId, vehicleId = VEHICLE.id, lines = [], jobTemplateIds, ...rest } = body;
    const { appointmentId, ...work } = rest;
    const record: ServiceRecord = {
      ...(before ?? { ...RECORD, id: `record-${++this.jobs}`, version: 0 }),
      vehicle: before?.vehicle ?? { ...RECORD.vehicle, id: vehicleId },
      warrantyNote: undefined,
      ...work,
      mechanic: { id: mechanicId, fullName: NAMES[mechanicId] },
      // Left out, they stay as they are.
      jobTemplates: jobTemplateIds?.map((id) => ({ id, name: id })) ?? before?.jobTemplates ?? [],
      lines: lines.map((line) => ({ ...line, lineTotal: line.quantity * line.unitPrice })),
      // The body says which one it has changed.
      version: (before?.version ?? 0) + 1,
    };
    this.records.set(record.id, record);
    if (appointmentId !== undefined) {
      this.begin(appointmentId, record);
    }
    if (
      before !== undefined &&
      !FINISHED.includes(before.status) &&
      FINISHED.includes(record.status)
    ) {
      this.finish(record.id);
    }
    const { vehicle, mileageKm } = record;
    this.odometers?.set(vehicle.id, Math.max(mileageKm, this.odometers.get(vehicle.id) ?? 0));
    this.changed(before, record, this.sender);
    return record;
  }

  private photo({ params }: HttpRequest<unknown>): Attachment {
    const photo: Attachment = {
      id: `photo-${this.photos.length + 1}`,
      vehicleId: params.get('vehicleId') ?? VEHICLE.id,
      serviceRecordId: params.get('serviceRecordId') ?? undefined,
      kind: 'OTHER',
      fileName: params.get('fileName') ?? '',
      contentType: 'image/jpeg',
      sizeBytes: 1,
      uploadedBy: { id: 'user-vlad', fullName: 'Vlad Stănescu' },
      createdAt: '2026-12-30T10:00:00Z',
      url: 'http://storage.test/photo',
    };
    this.photos.push(photo);
    this.added(photo, this.sender);
    return photo;
  }

  private toBody(record: ServiceRecord): UpdateServiceRecordRequest {
    const { mechanic, serviceDate, mileageKm, description, status, warrantyNote, version } = record;
    const jobTemplateIds = record.jobTemplates.map(({ id }) => id);
    const lines = record.lines.map(({ kind, description, quantity, unitPrice }) => ({
      kind,
      description,
      quantity,
      unitPrice,
    }));
    return {
      mechanicId: mechanic.id,
      serviceDate,
      mileageKm,
      description,
      status,
      warrantyNote,
      jobTemplateIds,
      lines,
      version,
    };
  }

  private lost(): Observable<never> {
    return throwError(
      () => new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') }),
    );
  }
}

function refused(status: number, code: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { code, fieldErrors: [] } });
}
