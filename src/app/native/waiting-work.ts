import {
  AttachmentKind,
  CreateServiceRecordRequest,
  CustomerSummary,
  JobTemplateSummary,
  ServiceRecord,
  VehicleSummary,
} from '../core/api/models';
import { Problem } from '../core/api/problem';
import { LineInput, Work } from '../core/api/work';
import { Changes } from './work-changes';

/** The ids that this phone gives to what is not on the server yet. */
const WAITING = 'waiting-';

export const waitingId = (key: string) => WAITING + key;
/** The entry that a waiting job or photo is. */
export const entryOf = (id: string) => id.slice(WAITING.length);
export const isWaitingId = (id: string) => id.startsWith(WAITING);

/**
 * - `waits`: the server has done nothing with its key, so it can still be changed.
 * - `sent`: it is under way, or no answer has come. The server may have it.
 * - `refused`: the server has said no, and done nothing.
 * - `asks`: both have changed the lines, and nothing was done.
 * - `unclear`: the server may have it, and only a person can find out.
 *
 * The last three wait for a person. What follows from each is in `outbox-rules.ts`.
 */
export type State = 'waits' | 'sent' | 'refused' | 'asks' | 'unclear';

interface Common {
  /** Of what is written in the file, for the versions of the app to come (ADR 0020). */
  readonly format: 1;
  /** The key with which it is sent, so that the server does it only once. It never changes, whatever is written into it. */
  readonly id: string;
  readonly order: number;
  readonly vehicle: VehicleSummary;
  /** By the clock of the server. */
  readonly since: number;
  readonly state: State;
  /** When it was sent for the first time. The server remembers a key for 30 days from its first arrival. */
  readonly sentSince?: number;
  /** When the server began to fail at it. */
  readonly failingSince?: number;
  /** Why it was refused, or is unclear. */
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
  /** The job on the server that the changes go into. If it is missing, it is loaded first. */
  readonly before?: ServiceRecord;
  /** What the person saw when they began, or what a colleague has made of it since. The changes are counted from here. */
  readonly basis: Work;
  readonly changes: Changes;
  readonly shown: ServiceRecord;
  /** The newest version, while it asks about the lines. */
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

export type WaitingJob = NewWork | ChangedWork;
export type Entry = WaitingJob | WaitingPhoto;

/** A job as its page shows it before the server has seen it. Nobody adds amounts up on a phone (ADR 0017). */
export function shownWork(
  about: Pick<ServiceRecord, 'id' | 'vehicle' | 'createdAt' | 'version'> & {
    readonly customer?: CustomerSummary;
  },
  { mechanicId, lines = [], jobTemplateIds = [], ...work }: Work,
  {
    mechanicName,
    now,
    types = [],
  }: {
    readonly mechanicName: string;
    readonly now: number;
    /** Those whose names are known. */
    readonly types?: readonly JobTemplateSummary[];
  },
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
    jobTemplates: jobTemplateIds.map(
      (id) => types.find((type) => type.id === id) ?? { id, name: '' },
    ),
    lines: lines.map((line: LineInput) => ({ ...line, lineTotal: 0 })),
    total: 0,
    updatedAt: new Date(now).toISOString(),
  };
}
