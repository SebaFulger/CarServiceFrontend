import { RECORD } from '../../testing/records';
import { ServiceRecord } from '../core/api/models';
import { workOf } from '../core/api/work';
import { changesBetween, join } from './work-changes';

const OIL = { kind: 'PART', description: 'Ulei 5W30', quantity: 5, unitPrice: 83 } as const;
const WORK = workOf(RECORD);

describe('the changes of a job', () => {
  it('are only what somebody has changed, also after they lay in a file', () => {
    const changes = changesBetween(WORK, { ...WORK, mileageKm: 142400, warrantyNote: undefined });

    expect(changes).toEqual({ mileageKm: 142400, warrantyNote: null });
    expect(JSON.parse(JSON.stringify(changes))).toEqual(changes);
    expect(changesBetween(WORK, { ...WORK })).toEqual({});
  });

  it('go into a newer version field by field', () => {
    const changes = changesBetween(WORK, { ...WORK, description: 'Schimb ulei', lines: [OIL] });
    const latest: ServiceRecord = { ...RECORD, status: 'INVOICED', mileageKm: 142500, version: 2 };

    expect(join(WORK, changes, latest)).toEqual({
      work: {
        ...WORK,
        status: 'INVOICED',
        mileageKm: 142500,
        description: 'Schimb ulei',
        lines: [OIL],
      },
      replaced: [],
      linesDiffer: false,
    });
  });

  it('win over the same field of a colleague, whose text is told', () => {
    const changes = changesBetween(WORK, {
      ...WORK,
      description: 'Schimb ulei',
      warrantyNote: undefined,
      mechanicId: 'user-ioana',
    });
    const latest: ServiceRecord = {
      ...RECORD,
      description: 'Ulei și filtre, verificat și frâna',
      warrantyNote: '24 luni',
      mechanic: { id: 'user-dan', fullName: 'Dan Pop' },
      version: 2,
    };

    const { work, replaced } = join(WORK, changes, latest);
    expect(work).toMatchObject({ description: 'Schimb ulei', mechanicId: 'user-ioana' });
    expect(work.warrantyNote).toBeUndefined();
    expect(replaced).toEqual([
      { field: 'mechanicId', text: 'Dan Pop' },
      { field: 'description', text: 'Ulei și filtre, verificat și frâna' },
      { field: 'warrantyNote', text: '24 luni' },
    ]);
  });

  it('are no news when both have written the same', () => {
    const changes = changesBetween(WORK, { ...WORK, status: 'INVOICED', lines: [OIL] });
    const latest: ServiceRecord = {
      ...RECORD,
      status: 'INVOICED',
      lines: [{ ...OIL, lineTotal: 415 }],
      version: 2,
    };

    expect(join(WORK, changes, latest)).toMatchObject({ replaced: [], linesDiffer: false });
  });

  it('never decide about lines that both have changed', () => {
    const changes = changesBetween(WORK, { ...WORK, lines: [OIL] });
    const latest: ServiceRecord = { ...RECORD, lines: [], total: 0, version: 2 };

    expect(join(WORK, changes, latest).linesDiffer).toBe(true);
    expect(join(WORK, { mileageKm: 1 }, latest).linesDiffer).toBe(false);
  });

  it('take the reason for the kilometres along', () => {
    const reason = 'Ceas schimbat';
    expect(changesBetween(WORK, { ...WORK, mileageOverrideReason: reason })).toEqual({
      mileageOverrideReason: reason,
    });
  });
});
