import { inject, Injectable } from '@angular/core';
import { isConnectionProblem, Problem, ProblemCode } from '../api/problem';
import { OFFLINE_COPY } from '../device/offline-copy';
import { TextKey } from './text-key';
import { Texts } from './texts';

/** What a problem means on one page, where the general text would mislead. */
export type Explained = Partial<Record<ProblemCode, string>>;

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
  // A phone gets a page of its own for this. In a browser the newest version is one reload away.
  CLIENT_TOO_OLD: 'problem.stalePage',
  REGISTRATION_CLOSED: 'problem.registrationClosed',
  ACCOUNT_DISABLED: 'problem.accountDisabled',
  SHOP_SUSPENDED: 'problem.shopSuspended',
  SHOP_CLOSED: 'problem.shopClosed',
  SHOP_NOT_FOUND: 'problem.shopNotFound',
  NOT_FOUND: 'problem.notFound',
  CUSTOMER_NOT_FOUND: 'problem.customerNotFound',
  VEHICLE_NOT_FOUND: 'problem.vehicleNotFound',
  SERVICE_RECORD_NOT_FOUND: 'problem.serviceRecordNotFound',
  JOB_TEMPLATE_NOT_FOUND: 'problem.jobTemplateNotFound',
  MAINTENANCE_NOT_FOUND: 'problem.maintenanceNotFound',
  APPOINTMENT_NOT_FOUND: 'problem.appointmentNotFound',
  TIME_OFF_NOT_FOUND: 'problem.timeOffNotFound',
  ATTACHMENT_NOT_FOUND: 'problem.attachmentNotFound',
  SHARE_LINK_NOT_FOUND: 'problem.shareLinkNotFound',
  USER_NOT_FOUND: 'problem.userNotFound',
  INVITATION_NOT_FOUND: 'problem.invitationNotFound',
  LINK_NOT_VALID: 'problem.linkNotValid',
  EMAIL_TAKEN: 'problem.emailTaken',
  LICENSE_PLATE_TAKEN: 'problem.plateTaken',
  VIN_TAKEN: 'problem.vinTaken',
  TEMPLATE_NAME_TAKEN: 'problem.templateNameTaken',
  STALE_VERSION: 'problem.staleVersion',
  LAST_OWNER: 'problem.lastOwner',
  MILEAGE_CONFLICT: 'problem.mileageConflict',
  MECHANIC_BUSY: 'problem.mechanicBusy',
  CURRENCY_LOCKED: 'problem.currencyLocked',
  FILE_NOT_ACCEPTED: 'problem.fileNotAccepted',
  EXPORT_TOO_LARGE: 'problem.exportTooLarge',
  STORAGE_FULL: 'problem.storageFull',
  OUTBOX_FULL: 'problem.outboxFull',
  PHONE_FULL: 'problem.phoneFull',
  MAYBE_SENT: 'problem.maybeSent',
  UPLOADS_UNAVAILABLE: 'problem.uploadsUnavailable',
  PAYLOAD_TOO_LARGE: 'problem.tooLarge',
  TOO_MANY_ATTEMPTS: 'problem.tooManyAttempts',
  RATE_LIMITED: 'problem.rateLimited',
};

/** Says what went wrong and what to do next, in the active language. */
@Injectable({ providedIn: 'root' })
export class ProblemTexts {
  private readonly texts = inject(Texts);
  private readonly copy = inject(OFFLINE_COPY);

  describe(problem: Problem, explained: Explained = {}): string {
    const { code, requestId, retryAfterSeconds } = problem;
    const own = explained[code];
    if (own !== undefined) {
      return own;
    }
    const { t } = this.texts;
    if (isConnectionProblem(problem) && this.copy?.asOf() !== undefined) {
      return t('problem.needsSignal');
    }
    const key = TEXTS[code];
    if (key === undefined) {
      return requestId === undefined
        ? t('problem.unexpected')
        : t('problem.unexpectedWithId', { requestId });
    }
    return t(key, { wait: this.wait(retryAfterSeconds ?? 0) });
  }

  /** Rounded up, so that nobody comes back too early. Invitations are limited for a whole day. */
  private wait(seconds: number): string {
    const minutes = Math.max(1, Math.ceil(seconds / 60));
    return minutes < 120
      ? this.texts.count('count.minutes', minutes)
      : this.texts.count('count.hours', Math.ceil(minutes / 60));
  }
}
