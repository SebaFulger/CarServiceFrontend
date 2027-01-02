import { APPOINTMENT, calendarOf, SETTINGS } from '../../../testing/records';
import { Appointment } from '../../core/api/models';
import { openingOn } from '../../shared/appointments/open-days';
import { blocksOf, gapsOf, hoursOf, sharesOf } from './day-plan';

const DAY = '2027-01-12';

function at(startTime: string, endTime: string, rest: Partial<Appointment> = {}): Appointment {
  return { ...APPOINTMENT, id: startTime, startTime, endTime, ...rest };
}

describe('the plan of a day', () => {
  it('has a column for each mechanic, first what nobody has taken on and last who has left', () => {
    const shares = sharesOf(
      DAY,
      calendarOf([
        at('08:00', '09:00', { mechanic: { id: 'user-gone', fullName: 'Radu Plecat' } }),
        at('09:00', '10:00', { mechanic: undefined }),
        at('10:00', '11:00'),
        at('11:00', '12:00', { status: 'CANCELLED' }),
        at('12:00', '13:00', { status: 'NO_SHOW' }),
        at('13:00', '14:00', { day: '2027-01-13' }),
      ]),
    );

    expect(
      shares.map(({ mechanic, appointments }) => [
        mechanic?.fullName,
        appointments.map(({ id }) => id),
      ]),
    ).toEqual([
      [undefined, ['09:00']],
      ['Ioana Șerban', []],
      ['Vlad Stănescu', ['10:00']],
      ['Radu Plecat', ['08:00']],
    ]);
  });

  it('leaves out the column without a mechanic when nothing is in it', () => {
    expect(sharesOf(DAY, calendarOf([])).map(({ mechanic }) => mechanic?.id)).toEqual([
      'user-ioana',
      'user-vlad',
    ]);
  });

  it('knows who is off, on the first and on the last day too', () => {
    const calendar = calendarOf([], {
      timeOff: [
        {
          id: 'off-1',
          mechanic: { id: 'user-vlad', fullName: 'Vlad Stănescu' },
          fromDay: '2027-01-12',
          toDay: '2027-01-14',
        },
      ],
    });
    const isOff = (day: string) =>
      sharesOf(day, calendar).find(({ mechanic }) => mechanic?.id === 'user-vlad')?.timeOff !==
      undefined;

    expect(
      ['2027-01-11', '2027-01-12', '2027-01-14', '2027-01-15'].map((day) => isOff(day)),
    ).toEqual([false, true, true, false]);
  });

  it('runs from opening to closing, and further if something lies outside', () => {
    const opening = openingOn(DAY, SETTINGS.openingHours);

    expect(hoursOf(opening, [])).toEqual({ from: 480, to: 1020 });
    expect(hoursOf(opening, [at('07:20', '08:00'), at('17:00', '18:10')])).toEqual({
      from: 420,
      to: 1140,
    });
    expect(hoursOf(undefined, [])).toBeUndefined();
    expect(hoursOf(undefined, [at('10:00', '11:00')])).toEqual({ from: 600, to: 660 });
  });

  it('puts those side by side that overlap, and only those', () => {
    const blocks = blocksOf([
      at('08:00', '10:00'),
      at('09:00', '09:30', { id: 'asked' }),
      at('09:30', '11:00', { id: 'asked too' }),
      at('11:00', '12:00'),
    ]);

    expect(blocks.map(({ appointment, lane, lanes }) => [appointment.id, lane, lanes])).toEqual([
      ['08:00', 0, 2],
      ['asked', 1, 2],
      ['asked too', 1, 2],
      ['11:00', 0, 1],
    ]);
  });

  it('gives a short one enough room to be read, and moves the next one aside', () => {
    const [first, second] = blocksOf([at('11:00', '11:20'), at('11:20', '11:40')]);

    expect(first.span).toEqual({ from: 660, to: 690 });
    expect([first.lane, second.lane]).toEqual([0, 1]);
  });

  it('finds the room between appointments, also below one that is longer than the next', () => {
    const hours = { from: 480, to: 1020 };

    expect(gapsOf(hours, [])).toEqual([hours]);
    expect(
      gapsOf(hours, [
        at('08:00', '12:00'),
        at('09:00', '10:00'),
        at('12:20', '13:00'),
        at('16:00', '18:00'),
      ]),
    ).toEqual([{ from: 780, to: 960 }]);
  });
});
