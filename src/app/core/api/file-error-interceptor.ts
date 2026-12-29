import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, from, switchMap, throwError } from 'rxjs';

/**
 * Whoever asks for a file also gets the error as one. This turns it back into the common error body, so that
 * an expired token is recognised and the page can say what went wrong.
 */
export const fileErrorInterceptor: HttpInterceptorFn = (request, next) =>
  request.responseType === 'blob'
    ? next(request).pipe(
        catchError((error: unknown) =>
          from(withReadableBody(error)).pipe(switchMap((readable) => throwError(() => readable))),
        ),
      )
    : next(request);

async function withReadableBody(error: unknown): Promise<unknown> {
  if (!(error instanceof HttpErrorResponse) || !(error.error instanceof Blob)) {
    return error;
  }
  const { headers, status, url } = error;
  const text = await error.error.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    // A proxy has answered in place of the API.
  }
  return new HttpErrorResponse({ error: body, headers, status, url: url ?? undefined });
}
