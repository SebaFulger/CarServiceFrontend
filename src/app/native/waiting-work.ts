import {
  AttachmentKind,
  CreateServiceRecordRequest,
  CustomerSummary,
  ServiceRecord,
  VehicleSummary,
} from '../core/api/models';
import { Problem } from '../core/api/problem';
import { Changes, LineInput, Work } from './work-changes';

/** The ids that this phone gives to what is not on the server yet. */
const WAITING = 'waiting-';

export const waitingId = (key: string) => WAITING + key;
export const isWaitingId = (id: string) => id.startsWith(WAITING);

interface Common {
  /** Of what is written in the file, for the versions of the app to come (ADR 0020). */
  readonly format: 1;
  /** The key with which it is sent, so that the server does it only once. */
  readonly id: string;
  readonly order: number;
  readonly vehicle: VehicleSummary;
  /** By the clock of the server. */
  readonly since: number;
  /** It was sent, and nobody knows whether it arrived. */
  readonly tried: boolean;
  /** When it was sent for the first time. The server remembers a key for 30 days from its first arrival. */
  readonly triedSince?: number;
  /** A person has to do something. */
  readonly stopped: boolean;
  readonly problem?: Problem;
}

export interface NewWork extends Common {
  readonly kind: 'new';
  readonly recordId: string;
  readonly creation: CreateServiceRecordRequest;
  readonly shown: ServiceRecord;
}

export interface ChangedWork extends Common {
  readonly kind: 'change';
  readonly recordId: string;
  /** The job on the server that the changes go into. Missing while an earlier entry for the same job is on its way. */
  readonly before?: ServiceRecord;
  /** What the person saw when they began, or what a colleague has made of it since. The changes are counted from here. */
  readonly basis: Work;
  readonly changes: Changes;
  readonly shown: ServiceRecord;
  /** The newest version, if both have changed the lines. */
  readonly theirs?: ServiceRecord;
}

export interface WaitingPhoto extends Common {
  readonly kind: 'photo';
  readonly recordId?: string;
  readonly attachmentKind: AttachmentKind;
  readonly fileName: string;
  readonly contentType: string;
  readonly sizeBytes: number;
}

export type Entry = NewWork | ChangedWork | WaitingPhoto;

/** A job as its page shows it before the server has seen it. Nobody adds amounts up on a phone (ADR 0017). */
export function shownWork(
  about: Pick<ServiceRecord, 'id' | 'vehicle' | 'createdAt' | 'version'> & {
    readonly customer?: CustomerSummary;
  },
  { mechanicId, lines = [], ...work }: Work,
  { mechanicName, now }: { readonly mechanicName: string; readonly now: number },
): ServiceRecord {
  const { id, vehicle, customer, createdAt, version } = about;
  const { serviceDate, mileageKm, description, status, warrantyNote } = work;
  return {
    id,
    vehicle,
    customer,
    createdAt,
    version,
    serviceDate,
    mileageKm,
    description,
    status,
    warrantyNote,
    mechanic: { id: mechanicId, fullName: mechanicName },
    lines: lines.map((line: LineInput) => ({ ...line, lineTotal: 0 })),
    total: 0,
    updatedAt: new Date(now).toISOString(),
  };
}
