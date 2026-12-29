import { HttpInterceptorFn } from '@angular/common/http';

/**
 * A weak signal can leave a request hanging. Two attempts and the pause between them have to fit into
 * the 30 seconds in which the API accepts a repeated refresh.
 */
const TIMEOUT_MS = 12_000;

/** A file takes longer than anything else, so whoever sends or fetches one says how long. */
export const timeoutInterceptor: HttpInterceptorFn = (request, next) =>
  next(request.timeout === undefined ? request.clone({ timeout: TIMEOUT_MS }) : request);
