import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { getConfig } from '@testing-library/dom';
import {
  ApiError,
  CurrentUser,
  ErrorCode,
  FieldErrorCode,
  Role,
  SessionResponse,
} from '../app/core/api/models';

/** Waits until the app has sent this request and hands it over to be answered. */
export function nextRequest(method: string, path: string): Promise<TestRequest> {
  const http = TestBed.inject(HttpTestingController);
  return vi.waitFor(
    () => http.expectOne((request) => request.method === method && request.url === path),
    { interval: 5, timeout: getConfig().asyncUtilTimeout },
  );
}

export function currentUser(role: Role = 'OWNER'): CurrentUser {
  return {
    id: 'user-ioana',
    fullName: 'Ioana Șerban',
    email: 'ioana@atelier-nord.test',
    role,
    version: 4,
    shop: {
      id: 'shop-nord',
      name: 'Atelier Nord',
      city: 'Cluj-Napoca',
      currency: 'RON',
      timeZone: 'Europe/Bucharest',
      language: 'RO',
    },
  };
}

/** Everyone has one session here, which is named after them. */
export function sessionOf(user: CurrentUser, accessToken = 'token-1'): SessionResponse {
  return { sessionId: `session-of-${user.id}`, accessToken, expiresInSeconds: 900, user };
}

/** What another tab says when the session of `currentUser` is over. */
export function closedElsewhere(reason: 'signed-out' | 'ended') {
  return { type: 'closed', reason, sessionId: 'session-of-user-ioana' };
}

/** Answers with the error body that every endpoint shares. */
export function refuse(
  request: TestRequest,
  status: number,
  code: ErrorCode | (string & {}),
  {
    fields = {},
    headers = {},
  }: { fields?: Record<string, FieldErrorCode>; headers?: Record<string, string> } = {},
): void {
  const body: ApiError = {
    status,
    code: code as ErrorCode,
    message: 'For developers only',
    fieldErrors: Object.entries(fields).map(([field, fieldCode]) => ({
      field,
      code: fieldCode,
      message: 'For developers only',
    })),
    requestId: 'request-1',
  };
  request.flush(body, { status, statusText: 'Refused', headers });
}

export function loseConnection(request: TestRequest): void {
  request.error(new ProgressEvent('error'));
}

/** What tells the server that a request is the same one again. Fails for anything that is no UUID. */
export function keyOf({ request }: TestRequest): string {
  const key = request.headers.get('Idempotency-Key') ?? '';
  expect(key).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  return key;
}

/** The query of a request, as the server would read it. */
export function queryOf({ request }: TestRequest): Record<string, string | null> {
  return Object.fromEntries(request.params.keys().map((key) => [key, request.params.get(key)]));
}

/** The body of a request as the server would read it. */
export function bodyOf({ request }: TestRequest): unknown {
  return JSON.parse(request.serializeBody() as string);
}
