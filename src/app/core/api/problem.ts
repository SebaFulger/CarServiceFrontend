import { HttpErrorResponse } from '@angular/common/http';
import { ApiError, ErrorCode, FieldError } from './models';

/** Failures that happen before the API can answer with a code of its own. The last three are those of a phone. */
type TransportCode =
  | 'OFFLINE'
  | 'TIMEOUT'
  | 'UNAVAILABLE'
  | 'UNEXPECTED'
  | 'OUTDATED'
  | 'OUTBOX_FULL'
  | 'PHONE_FULL'
  | 'MAYBE_SENT';

export type ProblemCode = ErrorCode | TransportCode;

/** Everything a screen needs to explain why a request failed. */
export interface Problem {
  /** The API may be newer than this app and send a code that is not in the type. */
  readonly code: ProblemCode;
  readonly fieldErrors: readonly FieldError[];
  readonly requestId?: string;
  readonly retryAfterSeconds?: number;
}

export function toProblem(error: unknown): Problem {
  if (!(error instanceof HttpErrorResponse)) {
    return { code: 'UNEXPECTED', fieldErrors: [] };
  }
  if (error.status === 0) {
    return { code: isTimeout(error) ? 'TIMEOUT' : 'OFFLINE', fieldErrors: [] };
  }
  const body: unknown = error.error;
  if (isApiError(body)) {
    return {
      code: body.code,
      fieldErrors: body.fieldErrors,
      requestId: body.requestId,
      retryAfterSeconds: retryAfter(error),
    };
  }
  // A proxy answered instead of the API.
  return { code: error.status >= 500 ? 'UNAVAILABLE' : 'UNEXPECTED', fieldErrors: [] };
}

/**
 * A file of the app itself could not be downloaded, and the browser does not say why. A page that has been
 * open for a while most likely asked for a file of a version that is gone, unless there is no signal.
 */
export function downloadProblem(whenOnline: 'OUTDATED' | 'UNAVAILABLE' = 'OUTDATED'): Problem {
  return { code: navigator.onLine ? whenOnline : 'OFFLINE', fieldErrors: [] };
}

/** True when the answer never arrived, so the server may or may not have done the work. */
export function isConnectionProblem(problem: Problem): boolean {
  return problem.code === 'OFFLINE' || problem.code === 'TIMEOUT';
}

/** True when nobody can tell whether the work was done: no answer, or one from a proxy in place of the API. */
export function isOutcomeUnknown(problem: Problem): boolean {
  return isConnectionProblem(problem) || problem.code === 'UNAVAILABLE';
}

/** True when the same request may work in a moment, without anybody changing anything. */
export function passesByItself(problem: Problem): boolean {
  return isOutcomeUnknown(problem) || problem.code === 'RATE_LIMITED';
}

function isTimeout(error: HttpErrorResponse): boolean {
  return error.error instanceof DOMException && error.error.name === 'TimeoutError';
}

function isApiError(body: unknown): body is ApiError {
  return (
    typeof body === 'object' &&
    body !== null &&
    'code' in body &&
    typeof body.code === 'string' &&
    'fieldErrors' in body &&
    Array.isArray(body.fieldErrors)
  );
}

function retryAfter(error: HttpErrorResponse): number | undefined {
  const seconds = Number.parseInt(error.headers.get('Retry-After') ?? '', 10);
  return Number.isNaN(seconds) ? undefined : seconds;
}
