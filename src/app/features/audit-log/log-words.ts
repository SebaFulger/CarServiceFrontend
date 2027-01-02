import { inject, Injectable } from '@angular/core';
import {
  AuditAction,
  AuditChange,
  AuditEntry,
  AuditField,
  AuditSubject,
} from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { APPOINTMENT_TEXTS } from '../../core/i18n/appointment-texts';
import { NOTICE_TEXTS } from '../../core/i18n/notice-texts';
import { ROLE_TEXTS } from '../../core/i18n/role-texts';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { STATUS_TEXTS } from '../../core/i18n/work-texts';
import { FILE_KIND_TEXTS } from '../../shared/attachments/file-kind-texts';

/** What someone did, where the action alone would not say what it was about. */
const DEEDS: Partial<Record<`${AuditAction} ${AuditSubject}`, TextKey>> = {
  'CREATED SHOP': 'log.did.createdShop',
  'UPDATED SHOP': 'log.did.updatedShop',
  'CREATED USER': 'log.did.createdAccount',
  'UPDATED USER': 'log.did.updatedColleague',
  'DELETED USER': 'log.did.deletedColleague',
  'CREATED INVITATION': 'log.did.invited',
  'DELETED INVITATION': 'log.did.withdrewInvitation',
  'CREATED CUSTOMER': 'log.did.createdCustomer',
  'UPDATED CUSTOMER': 'log.did.updatedCustomer',
  'EXPORTED CUSTOMER': 'log.did.exportedCustomer',
  'CREATED VEHICLE': 'log.did.createdVehicle',
  'UPDATED VEHICLE': 'log.did.updatedVehicle',
  'DELETED VEHICLE': 'log.did.deletedVehicle',
  'CREATED SERVICE_RECORD': 'log.did.createdWork',
  'UPDATED SERVICE_RECORD': 'log.did.updatedWork',
  'DELETED SERVICE_RECORD': 'log.did.deletedWork',
  'CREATED JOB_TEMPLATE': 'log.did.createdTemplate',
  'UPDATED JOB_TEMPLATE': 'log.did.updatedTemplate',
  'DELETED JOB_TEMPLATE': 'log.did.deletedTemplate',
  'CREATED ATTACHMENT': 'log.did.addedFile',
  'DELETED ATTACHMENT': 'log.did.deletedFile',
  'CREATED SHARE_LINK': 'log.did.madeLink',
  'DELETED SHARE_LINK': 'log.did.stoppedLink',
  'CREATED APPOINTMENT': 'log.did.madeAppointment',
  'UPDATED APPOINTMENT': 'log.did.updatedAppointment',
  'DELETED APPOINTMENT': 'log.did.deletedAppointment',
};

/** Days off stand in the log as appointments, and only their fields tell them apart. */
const TIME_OFF_DEEDS: Partial<Record<AuditAction, TextKey>> = {
  CREATED: 'log.did.notedTimeOff',
  DELETED: 'log.did.deletedTimeOff',
};

/** Whoever is not a colleague. */
const OTHERS: Partial<Record<AuditEntry['actor'], TextKey>> = {
  CUSTOMER: 'log.customer',
  PLATFORM_ADMIN: 'log.platform',
};

const EXPORTS = {
  CUSTOMERS: 'log.did.exportedCustomers',
  VEHICLES: 'log.did.exportedVehicles',
  SERVICE_RECORDS: 'log.did.exportedWork',
} as const satisfies Record<string, TextKey>;

/** Everything that the API of today can log. A newer one may know more. */
const ACTIONS: Partial<Record<string, TextKey>> = {
  CREATED: 'log.did.created',
  UPDATED: 'log.did.updated',
  DELETED: 'log.did.deleted',
  ARCHIVED: 'log.did.archived',
  RESTORED: 'log.did.restored',
  ERASED: 'log.did.erased',
  CUSTOMER_CHANGED: 'log.did.changedOwner',
  CUSTOMER_CORRECTED: 'log.did.correctedOwner',
  MILEAGE_OVERRIDDEN: 'log.did.overrodeMileage',
  SIGNED_IN: 'log.did.signedIn',
  PASSWORD_CHANGED: 'log.did.changedPassword',
  EMAIL_CHANGED: 'log.did.changedEmail',
  INVITATION_ACCEPTED: 'log.did.joined',
  EXPORTED: 'log.did.exported',
  SUSPENDED: 'log.did.suspended',
  REACTIVATED: 'log.did.reactivated',
  CLOSED: 'log.did.closed',
  MESSAGES_BLOCKED: 'log.did.blockedMessages',
  MESSAGES_ALLOWED: 'log.did.allowedMessages',
} satisfies Record<AuditAction, TextKey>;

/** The fields of the API as people call them, in the middle of a sentence. A newer one may know more. */
const FIELDS: Partial<Record<string, TextKey>> = {
  active: 'log.field.active',
  address: 'log.field.address',
  appointmentId: 'log.field.appointment',
  brand: 'log.field.brand',
  city: 'log.field.city',
  colour: 'log.field.colour',
  contactName: 'log.field.name',
  contactPhone: 'log.field.phone',
  contentType: 'log.field.contentType',
  currency: 'log.field.currency',
  customerId: 'log.field.customer',
  day: 'log.field.day',
  description: 'log.field.description',
  doneKm: 'log.field.doneKm',
  doneOn: 'log.field.doneOn',
  email: 'log.field.email',
  emailConsent: 'log.field.emailConsent',
  endTime: 'log.field.endTime',
  engine: 'log.field.engine',
  expiresAt: 'log.field.expiry',
  fileName: 'log.field.fileName',
  fromDay: 'log.field.fromDay',
  fuel: 'log.field.fuel',
  fullName: 'log.field.name',
  inspectionExpiresOn: 'log.field.inspection',
  insuranceExpiresOn: 'log.field.insurance',
  intervalKm: 'log.field.intervalKm',
  intervalMonths: 'log.field.intervalMonths',
  jobTemplateId: 'log.field.template',
  jobTemplateIds: 'log.field.templates',
  kind: 'log.field.kind',
  labourRate: 'log.field.labourRate',
  language: 'log.field.language',
  licensePlate: 'log.field.plate',
  lines: 'log.field.lines',
  logo: 'log.field.logo',
  marketingConsent: 'log.field.marketingConsent',
  mechanicId: 'log.field.mechanic',
  mileageKm: 'log.field.mileage',
  model: 'log.field.model',
  name: 'log.field.name',
  notes: 'log.field.notes',
  notices: 'log.field.notices',
  openingHours: 'log.field.openingHours',
  phone: 'log.field.phone',
  preferredChannel: 'log.field.preferredChannel',
  reportFooter: 'log.field.reportFooter',
  roadTaxExpiresOn: 'log.field.roadTax',
  role: 'log.field.role',
  serviceDate: 'log.field.date',
  serviceRecordId: 'log.field.work',
  sizeBytes: 'log.field.size',
  smsConsent: 'log.field.smsConsent',
  startTime: 'log.field.startTime',
  status: 'log.field.status',
  taxId: 'log.field.taxId',
  toDay: 'log.field.toDay',
  total: 'log.field.total',
  vehicleId: 'log.field.vehicle',
  vin: 'log.field.vin',
  warrantyNote: 'log.field.warranty',
  website: 'log.field.website',
  year: 'log.field.year',
} satisfies Record<AuditField, TextKey>;

/** Their values are ids, which say nothing to anyone. A colleague is an id too, but has a name here. */
const IDS: readonly AuditField[] = [
  'appointmentId',
  'customerId',
  'jobTemplateId',
  'jobTemplateIds',
  'serviceRecordId',
  'vehicleId',
];

/** Of a job and of an appointment. `DONE` means the same for both. */
const STATES: Partial<Record<string, TextKey>> = { ...APPOINTMENT_TEXTS, ...STATUS_TEXTS };

const FILE_TYPES = {
  'image/jpeg': 'log.fileType.photo',
  'image/png': 'log.fileType.photo',
  'application/pdf': 'log.fileType.pdf',
} as const satisfies Record<string, TextKey>;

const OWNER_CHANGES: readonly AuditAction[] = ['CUSTOMER_CHANGED', 'CUSTOMER_CORRECTED'];

/** What was there before matters as well. Whatever is new or gone has one value for each field. */
const CHANGES: readonly AuditAction[] = ['UPDATED', ...OWNER_CHANGES, 'MILEAGE_OVERRIDDEN'];

/** The log only counts the lines of work. As many as before means that something in them is different. */
function isEdited({ field, before, after }: AuditChange): boolean {
  return field === 'lines' && before === after;
}

/** Turns an entry of the log into words that an owner would use. */
@Injectable({ providedIn: 'root' })
export class LogWords {
  private readonly formats = inject(Formats);
  private readonly texts = inject(Texts);
  private readonly t = this.texts.t;
  private readonly count = this.texts.count;

  /** Goes on after `who`, as in "Vlad Stănescu a modificat o lucrare". */
  deed({ action, actor, subject, subjectId, user, changes }: AuditEntry): string {
    if (action === 'EXPORTED' && subject === 'SHOP') {
      return this.t(
        (EXPORTS as Partial<Record<string, TextKey>>)[changes[0]?.after ?? ''] ??
          'log.did.exported',
      );
    }
    const timeOff =
      subject === 'APPOINTMENT' && changes.some(({ field }) => field === 'fromDay')
        ? TIME_OFF_DEEDS[action]
        : undefined;
    if (timeOff !== undefined) {
      return this.t(timeOff);
    }
    const own =
      action === 'UPDATED' &&
      ((subject === 'USER' && subjectId === user?.id) ||
        (subject === 'CUSTOMER' && actor === 'CUSTOMER'));
    return this.t(
      own
        ? 'log.did.updatedSelf'
        : (DEEDS[`${action} ${subject}`] ?? ACTIONS[action] ?? 'log.did.updated'),
    );
  }

  who({ actor, user }: AuditEntry): string {
    if (actor === 'USER') {
      return user?.fullName ?? this.t('work.someone');
    }
    return this.t(OTHERS[actor] ?? 'app.name');
  }

  /**
   * What was entered or changed. The log has values only where they cannot say anything about a person.
   *
   * @param nameOf Names a colleague, because the log only has their id.
   */
  details({ action, changes }: AuditEntry, nameOf: (id: string) => string): string[] {
    if (action === 'EXPORTED') {
      return [];
    }
    // New work can be saved with a mileage that does not fit, and then nothing was there before.
    const isNew =
      action === 'MILEAGE_OVERRIDDEN' && changes.every(({ before }) => before === undefined);
    const isChange = CHANGES.includes(action) && !isNew;
    const known = changes.filter(
      (change) =>
        !IDS.includes(change.field) &&
        (change.before ?? change.after) !== undefined &&
        !isEdited(change),
    );
    const lines = known.map((change) =>
      this.t('log.value', {
        field: this.field(change),
        value: this.value(change, isChange, nameOf),
      }),
    );
    // Whatever is new or gone has all of its fields listed. Their names alone say nothing then, and
    // nothing new where the owner of a car is all that changed.
    const rest =
      isChange && !OWNER_CHANGES.includes(action)
        ? changes.filter((change) => !known.includes(change))
        : [];
    return rest.length === 0
      ? lines
      : [...lines, this.t('log.changed', { fields: this.formats.list(this.names(rest)) })];
  }

  private value(
    { field, before, after }: AuditChange,
    isChange: boolean,
    nameOf: (id: string) => string,
  ): string {
    const show = (value: string | undefined) =>
      value === undefined ? this.t('log.empty') : this.read(field, value, nameOf);
    return isChange ? `${show(before)} → ${show(after)}` : show(after ?? before);
  }

  private read(field: string, value: string, nameOf: (id: string) => string): string {
    switch (field) {
      case 'active':
        return this.t(value === 'true' ? 'team.active' : 'team.inactive');
      case 'contentType':
        return this.t(
          (FILE_TYPES as Partial<Record<string, TextKey>>)[value] ?? 'log.fileType.other',
        );
      case 'emailConsent':
      case 'marketingConsent':
      case 'smsConsent':
        return this.t(value === 'true' ? 'log.yes' : 'log.no');
      case 'kind':
        return this.t((FILE_KIND_TEXTS as Partial<Record<string, TextKey>>)[value]);
      case 'labourRate':
      case 'total':
        return this.formats.money(Number(value));
      case 'language':
        return this.t(value === 'EN' ? 'language.en' : 'language.ro');
      case 'mechanicId':
        return nameOf(value);
      case 'doneKm':
      case 'intervalKm':
      case 'mileageKm':
        return this.formats.kilometres(Number(value));
      case 'intervalMonths':
        return this.count('count.months', Number(value));
      case 'notices':
        return this.formats.list(
          value
            .split(', ')
            .map((kind) => this.t((NOTICE_TEXTS as Partial<Record<string, TextKey>>)[kind])),
        );
      case 'role':
        return this.t((ROLE_TEXTS as Partial<Record<string, TextKey>>)[value]);
      case 'sizeBytes':
        return this.formats.fileSize(Number(value));
      case 'status':
        return this.t(STATES[value]);
      case 'expiresAt':
        return this.formats.dayOf(value);
      case 'day':
      case 'doneOn':
      case 'fromDay':
      case 'inspectionExpiresOn':
      case 'insuranceExpiresOn':
      case 'roadTaxExpiresOn':
      case 'serviceDate':
      case 'toDay':
        return this.formats.day(value);
      default:
        return value;
    }
  }

  private field(change: AuditChange): string {
    return this.t(
      isEdited(change) ? 'log.field.lineTexts' : (FIELDS[change.field] ?? 'log.field.other'),
    );
  }

  /** Several fields may have no name here. One "other details" is enough. */
  private names(changes: readonly AuditChange[]): string[] {
    return [...new Set(changes.map((change) => this.field(change)))];
  }
}
