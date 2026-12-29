import { HttpErrorResponse, HttpEvent, HttpEventType, HttpResponse } from '@angular/common/http';
import { filter, firstValueFrom, map, Observable, tap, throwError, timeout } from 'rxjs';

/** Nothing has moved for this long. nginx waits 30 seconds for the API, which may scan the file meanwhile. */
const STANDSTILL_MS = 45_000;

/**
 * Follows a file on its way to the server and gives back the answer, or nothing if the sending was called off.
 *
 * @param onProgress Is told how much has been sent, in percent.
 */
export function arrival<Answer>(
  events: Observable<HttpEvent<Answer>>,
  onProgress: (percent: number) => void,
): Promise<Answer | null | undefined> {
  return firstValueFrom(
    events.pipe(
      timeout({ each: STANDSTILL_MS, with: () => throwError(standstill) }),
      tap((event) => {
        if (event.type === HttpEventType.UploadProgress && event.total) {
          onProgress(Math.floor((event.loaded / event.total) * 100));
        }
      }),
      filter((event) => event instanceof HttpResponse),
      map(({ body }) => body),
    ),
    { defaultValue: undefined },
  );
}

/** The same failure as that of a request that takes too long. */
function standstill(): HttpErrorResponse {
  return new HttpErrorResponse({ status: 0, error: new DOMException('', 'TimeoutError') });
}
