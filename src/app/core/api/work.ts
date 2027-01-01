import { ServiceRecord, UpdateServiceRecordRequest } from './models';
import { components } from './schema';

export type LineInput = components['schemas']['WorkLineInput'];

/** What a person can change about a job, without the number that says which version they have seen. */
export type Work = Omit<UpdateServiceRecordRequest, 'version'>;

export function workOf(record: ServiceRecord): Work {
  const { mechanic, serviceDate, mileageKm, description, status, warrantyNote, lines } = record;
  return {
    mechanicId: mechanic.id,
    serviceDate,
    mileageKm,
    description,
    status,
    warrantyNote,
    jobTemplateIds: typesOf(record),
    lines: lines.map(({ kind, description, quantity, unitPrice }) => ({
      kind,
      description,
      quantity,
      unitPrice,
    })),
  };
}

/** Nothing if nobody knows them: a phone may still have a job from before there were any. Left out, they stay. */
function typesOf({ jobTemplates }: Partial<ServiceRecord>): string[] | undefined {
  return jobTemplates?.map(({ id }) => id);
}

export function sameLines(
  one: readonly LineInput[] | undefined,
  other: readonly LineInput[] | undefined,
): boolean {
  const written = (lines: readonly LineInput[] = []) =>
    JSON.stringify(
      lines.map(({ kind, description, quantity, unitPrice }) => [
        kind,
        description,
        quantity,
        unitPrice,
      ]),
    );
  return written(one) === written(other);
}
