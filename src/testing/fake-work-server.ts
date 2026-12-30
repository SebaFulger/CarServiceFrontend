import {
  HttpErrorResponse,
  HttpEvent,
  HttpHeaders,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import {
  Attachment,
  CreateServiceRecordRequest,
  ServiceRecord,
  UpdateServiceRecordRequest,
} from '../app/core/api/models';
import { RECORD, VEHICLE } from './records';

const NAMES: Readonly<Record<string, string>> = {
  'user-vlad': 'Vlad Stănescu',
  'user-ioana': 'Ioana Șerban',
  'user-dan': 'Dan Pop',
};

/**
 * Stands in for the jobs and photos of the API, with what the queue of a phone relies on: versions, and keys that make a
 * repeated request harmless. It can be out of reach, and its answers can get lost after the work is done.
 */
export class FakeWorkServer {
  readonly records = new Map<string, ServiceRecord>();
  readonly photos: Attachment[] = [];
  /** What has arrived, in this order. */
  readonly log: string[] = [];
  private readonly keys = new Map<string, string>();
  private readonly sent: { method: string; key: string }[] = [];
  reachable = true;
  /** What time it is there. */
  now = () => Date.now();
  /** Decides for each answer whether it gets lost on its way back. */
  loses: () => boolean = () => false;
  /** Decides whether it refuses, with what. */
  refuses: (
    request: HttpRequest<unknown>,
  ) => { status: number; code: string; retryAfterSeconds?: number } | undefined = () => undefined;

  /** Hears of every change of a job, with who has sent it. */
  changed: (before: ServiceRecord, after: ServiceRecord, who: string) => void = () => undefined;
  sender = '';

  readonly answer = (request: HttpRequest<unknown>): Observable<HttpEvent<unknown>> => {
    if (!this.reachable) {
      return this.lost();
    }
    const path = request.url.replace('/api/v1', '');
    if (path === '/users/me') {
      // Only asked to see whether there is a signal.
      return this.loses() ? this.lost() : of(this.work(request, path) as HttpResponse<unknown>);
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
            error: { code: refusal.code, fieldErrors: [] },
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
  };

  /** Saves a change as the web app does, which has just loaded the job. */
  changeByColleague(id: string, change: Partial<UpdateServiceRecordRequest>): void {
    const record = this.records.get(id);
    if (record !== undefined) {
      this.store({ ...this.toBody(record), ...change }, record);
    }
  }

  /** With which keys it was asked, in this order. */
  keysOf(method: string): string[] {
    return this.sent.filter((request) => request.method === method).map(({ key }) => key);
  }

  /** It keeps them for 30 days. */
  forgetKeys(): void {
    this.keys.clear();
  }

  add(record: Partial<ServiceRecord> = {}): ServiceRecord {
    const added = { ...RECORD, ...record };
    this.records.set(added.id, added);
    return added;
  }

  private work(request: HttpRequest<unknown>, path: string) {
    const [, kind, id] = path.split('/') as [string, string, string?];
    const key = request.headers.get('Idempotency-Key');
    const made = key === null ? undefined : this.keys.get(key);
    if (path === '/uploads/attachments') {
      const existing = this.photos.find((photo) => photo.id === made);
      return this.made(key, existing ?? this.photo(request), 201);
    }
    if (path === '/users/me') {
      const headers = new HttpHeaders({ Date: new Date(this.now()).toUTCString() });
      return new HttpResponse({ status: 200, body: {}, headers });
    }
    if (kind !== 'service-records') {
      return refused(404, 'NOT_FOUND');
    }
    if (request.method === 'POST') {
      const body = request.body as CreateServiceRecordRequest;
      const existing = made === undefined ? undefined : this.records.get(made);
      return this.made(key, existing ?? this.store(body), 201);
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
    return body.version === record.version
      ? this.made(key, this.store(body, record), 200)
      : refused(409, 'STALE_VERSION');
  }

  /** All of them, whatever is asked for. */
  private page({ params }: HttpRequest<unknown>) {
    const items = [...this.records.values()];
    const page = Number(params.get('page') ?? 0);
    return { items, page, size: 20, totalItems: items.length, totalPages: 1 };
  }

  private made(key: string | null, body: { readonly id: string }, status: number) {
    if (key !== null) {
      this.keys.set(key, body.id);
    }
    return new HttpResponse({ status, body });
  }

  private store(
    body: Omit<CreateServiceRecordRequest, 'vehicleId'> & { readonly version?: number },
    before?: ServiceRecord,
  ): ServiceRecord {
    const { mechanicId, lines = [], ...work } = body;
    const record: ServiceRecord = {
      ...(before ?? { ...RECORD, id: `record-${this.records.size + 1}`, version: 0 }),
      warrantyNote: undefined,
      ...work,
      mechanic: { id: mechanicId, fullName: NAMES[mechanicId] },
      lines: lines.map((line) => ({ ...line, lineTotal: line.quantity * line.unitPrice })),
      // The body says which one it has changed.
      version: (before?.version ?? 0) + 1,
    };
    this.records.set(record.id, record);
    if (before !== undefined) {
      this.changed(before, record, this.sender);
    }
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
    return photo;
  }

  private toBody(record: ServiceRecord): UpdateServiceRecordRequest {
    const { mechanic, serviceDate, mileageKm, description, status, warrantyNote, version } = record;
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
