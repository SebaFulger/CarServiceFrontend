import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { isConnectionProblem, toProblem } from './problem';

const body = {
  status: 409,
  code: 'VIN_TAKEN',
  message: 'For developers only',
  fieldErrors: [{ field: 'vin', code: 'TAKEN', message: 'For developers only' }],
  requestId: 'request-7',
};

describe('toProblem', () => {
  it('keeps the code, the field errors and the request id of an API error', () => {
    expect(toProblem(new HttpErrorResponse({ status: 409, error: body }))).toEqual({
      code: 'VIN_TAKEN',
      fieldErrors: body.fieldErrors,
      requestId: 'request-7',
      retryAfterSeconds: undefined,
    });
  });

  it('reads how long to wait after too many attempts', () => {
    const error = new HttpErrorResponse({
      status: 429,
      error: { ...body, code: 'TOO_MANY_ATTEMPTS', fieldErrors: [] },
      headers: new HttpHeaders({ 'Retry-After': '840' }),
    });

    expect(toProblem(error).retryAfterSeconds).toBe(840);
  });

  it('recognises a lost connection and a request that took too long', () => {
    const offline = toProblem(new HttpErrorResponse({ status: 0, error: new ProgressEvent('x') }));
    const timeout = toProblem(
      new HttpErrorResponse({ status: 0, error: new DOMException('Timed out', 'TimeoutError') }),
    );

    expect(offline.code).toBe('OFFLINE');
    expect(timeout.code).toBe('TIMEOUT');
    expect([offline, timeout].every(isConnectionProblem)).toBe(true);
  });

  it('does not mistake the page of a broken proxy for an answer from the API', () => {
    const error = new HttpErrorResponse({ status: 502, error: '<html>Bad gateway</html>' });

    expect(toProblem(error)).toEqual({ code: 'UNAVAILABLE', fieldErrors: [] });
  });

  it('calls everything else unexpected', () => {
    expect(toProblem(new TypeError('x is undefined')).code).toBe('UNEXPECTED');
    expect(toProblem(new HttpErrorResponse({ status: 404, error: null })).code).toBe('UNEXPECTED');
  });
});
