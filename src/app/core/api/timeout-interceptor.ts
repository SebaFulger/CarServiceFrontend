import { HttpInterceptorFn } from '@angular/common/http';

/**
 * A weak signal can leave a request hanging. Two attempts and the pause between them have to fit into
 * the 30 seconds in which the API accepts a repeated refresh.
 */
const TIMEOUT_MS = 12_000;

export const timeoutInterceptor: HttpInterceptorFn = (request, next) =>
  next(request.clone({ timeout: TIMEOUT_MS }));
