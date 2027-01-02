import {
  HttpClient,
  HttpContext,
  HttpErrorResponse,
  HttpEvent,
  HttpEventType,
  HttpResponse,
} from '@angular/common/http';
import { inject, Injectable, Injector } from '@angular/core';
import {
  concatMap,
  defer,
  filter,
  firstValueFrom,
  map,
  Observable,
  of,
  switchMap,
  tap,
  throwError,
} from 'rxjs';
import { apiUrl, queryParams } from '../core/api/api-url';
import { Attachment, NewAttachment, ServiceRecord } from '../core/api/models';
import { isConnectionProblem, toProblem } from '../core/api/problem';
import { onlyOnce } from '../core/api/request-key';
import { workOf } from '../core/api/work';
import { Session } from '../core/session/session';
import { FROM_OUTBOX } from './from-outbox';
import { PhoneClock } from './phone-clock';
import { Entry, WaitingPhoto } from './waiting-work';
import { whileSignedIn } from './while-signed-in';
import { withChanges } from './work-changes';

const UPLOAD_TIMEOUT_MS = 600_000;

export type Answer = ServiceRecord | Attachment;
type Complete<Body> = HttpResponse<Body> & { readonly body: Body };

/** What the queue asks the server. Each answer is for one sitting. Once that is over there is none. */
@Injectable({ providedIn: 'root' })
export class OutboxRequests {
  private readonly http = inject(HttpClient);
  private readonly clock = inject(PhoneClock);
  /** For the session, which needs the queue itself when it is made. */
  private readonly injector = inject(Injector);
  private readonly context = new HttpContext().set(FROM_OUTBOX, true);

  /** @param recordId The job on the server that the entry is about. */
  send(
    sitting: AbortSignal,
    entry: Entry,
    recordId: string | undefined,
    { photo, progress }: { photo?: ArrayBuffer; progress: (event: HttpEvent<unknown>) => void },
  ): Promise<Complete<Answer> | undefined> {
    const answer = this.request(entry, recordId, photo).pipe(
      tap((event) => {
        if (event.type === HttpEventType.UploadProgress) {
          progress(event);
        }
      }),
      filter((event) => event instanceof HttpResponse),
      concatMap(complete),
    );
    return whileSignedIn(sitting, answer);
  }

  latest(sitting: AbortSignal, recordId: string): Promise<ServiceRecord | undefined> {
    const answer = this.http
      .get<ServiceRecord>(apiUrl('/service-records', recordId), {
        context: this.context,
        observe: 'response',
      })
      .pipe(
        concatMap(complete),
        map(({ body }) => body),
      );
    return whileSignedIn(sitting, answer);
  }

  /** A small question. Whatever the answer is, it shows that there is a signal again. */
  async isServerThere(sitting: AbortSignal): Promise<boolean> {
    try {
      const question = this.http.get(apiUrl('/users/me'), {
        context: this.context,
        observe: 'response',
      });
      const answer = await whileSignedIn(sitting, question);
      this.clock.learn(answer?.headers.get('Date') ?? null);
      return answer !== undefined;
    } catch (error) {
      return !isConnectionProblem(toProblem(error));
    }
  }

  private request(
    entry: Entry,
    recordId: string | undefined,
    photo: ArrayBuffer | undefined,
  ): Observable<HttpEvent<Answer>> {
    const options = {
      context: this.context,
      headers: onlyOnce(entry.id),
      observe: 'events',
    } as const;
    switch (entry.kind) {
      case 'new':
        return this.http.post<ServiceRecord>(apiUrl('/service-records'), entry.creation, options);
      case 'change': {
        const { before, changes } = entry;
        if (before === undefined || recordId === undefined) {
          throw new Error('Nobody has loaded the job yet');
        }
        const body = { ...withChanges(workOf(before), changes), version: before.version };
        return this.http.put<ServiceRecord>(apiUrl('/service-records', recordId), body, options);
      }
      case 'photo':
        return photo === undefined
          ? throwError(() => refusal(400, 'FILE_NOT_ACCEPTED'))
          : defer(() => this.injector.get(Session).freshen()).pipe(
              switchMap(() =>
                this.http.post<Attachment>(
                  apiUrl('/uploads/attachments'),
                  new Blob([photo], { type: entry.contentType }),
                  {
                    ...options,
                    params: queryParams(queryOf(entry, recordId)),
                    reportProgress: true,
                    timeout: UPLOAD_TIMEOUT_MS,
                  },
                ),
              ),
            );
    }
  }
}

function queryOf(
  { vehicle, attachmentKind: kind, fileName }: WaitingPhoto,
  serviceRecordId: string | undefined,
): NewAttachment {
  return { vehicleId: vehicle.id, serviceRecordId, kind, fileName };
}

/** An answer without its content has got lost on the way, like one that never came. */
function complete<Body>(response: HttpResponse<Body>): Observable<Complete<Body>> {
  return response.body === null ? throwError(() => refusal(0)) : of(response as Complete<Body>);
}

/** As the server would refuse it. */
export function refusal(status: number, code = ''): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { code, fieldErrors: [] } });
}

export function fail(error: HttpErrorResponse): Promise<never> {
  return firstValueFrom(throwError(() => error));
}
