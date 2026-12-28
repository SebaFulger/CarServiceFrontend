import { inject, Injectable } from '@angular/core';
import { Problem, ProblemCode } from '../api/problem';
import { TextKey } from './text-key';
import { Texts } from './texts';

/** Codes without an entry are our own mistakes, or newer than this version of the app. */
const TEXTS: Partial<Record<ProblemCode, TextKey>> = {
  OFFLINE: 'problem.offline',
  TIMEOUT: 'problem.timeout',
  UNAVAILABLE: 'problem.unavailable',
  OUTDATED: 'problem.stalePage',
  VALIDATION_FAILED: 'problem.validation',
  UNAUTHENTICATED: 'problem.signedOut',
  SESSION_ENDED: 'problem.signedOut',
  INVALID_CREDENTIALS: 'problem.credentials',
  FORBIDDEN: 'problem.forbidden',
  CSRF_FAILED: 'problem.stalePage',
  ACCOUNT_DISABLED: 'problem.accountDisabled',
  SHOP_SUSPENDED: 'problem.shopSuspended',
  NOT_FOUND: 'problem.notFound',
  VEHICLE_NOT_FOUND: 'problem.vehicleNotFound',
  SERVICE_RECORD_NOT_FOUND: 'problem.serviceRecordNotFound',
  USER_NOT_FOUND: 'problem.userNotFound',
  EMAIL_TAKEN: 'problem.emailTaken',
  LICENSE_PLATE_TAKEN: 'problem.plateTaken',
  VIN_TAKEN: 'problem.vinTaken',
  STALE_VERSION: 'problem.staleVersion',
  LAST_OWNER: 'problem.lastOwner',
  PAYLOAD_TOO_LARGE: 'problem.tooLarge',
  TOO_MANY_ATTEMPTS: 'problem.tooManyAttempts',
  RATE_LIMITED: 'problem.rateLimited',
};

/** Says what went wrong and what to do next, in the active language. */
@Injectable({ providedIn: 'root' })
export class ProblemTexts {
  private readonly texts = inject(Texts);

  describe({ code, requestId, retryAfterSeconds }: Problem): string {
    const { t, count } = this.texts;
    const key = TEXTS[code];
    if (key === undefined) {
      return requestId === undefined
        ? t('problem.unexpected')
        : t('problem.unexpectedWithId', { requestId });
    }
    const minutes = Math.max(1, Math.ceil((retryAfterSeconds ?? 0) / 60));
    return t(key, { wait: count('count.minutes', minutes) });
  }
}
