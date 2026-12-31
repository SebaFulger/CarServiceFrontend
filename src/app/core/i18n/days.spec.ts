import {
  addDays,
  addMonths,
  daysBetween,
  minutesOf,
  readDay,
  readTime,
  timeAt,
  weekdayOf,
  weekOf,
  weeksOfMonth,
} from './days';

// The clocks change in the night to 28 March and to 31 October 2027 in Romania and Portugal, and never in Japan.
describe.each(['Europe/Bucharest', 'Europe/Lisbon', 'Asia/Tokyo', 'America/Los_Angeles'])(
  'days in a browser in %s',
  (timeZone) => {
    beforeEach(() => {
      vi.stubEnv('TZ', timeZone);
      // Without this the test would prove nothing where the zone cannot be set.
      expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(timeZone);
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('follow each other also when a night is shorter or longer', () => {
      expect(addDays('2027-03-27', 1)).toBe('2027-03-28');
      expect(addDays('2027-03-28', 1)).toBe('2027-03-29');
      expect(addDays('2027-03-29', -1)).toBe('2027-03-28');
      expect(addDays('2027-10-30', 1)).toBe('2027-10-31');
      expect(addDays('2027-10-31', 1)).toBe('2027-11-01');
      expect(addDays('2027-11-01', -1)).toBe('2027-10-31');
      expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2);
      expect(daysBetween('2027-10-30', '2027-11-01')).toBe(2);
    });

    it('have the weekday that is printed on a calendar', () => {
      expect(weekdayOf('2027-03-27')).toBe('SATURDAY');
      expect(weekdayOf('2027-03-28')).toBe('SUNDAY');
      expect(weekdayOf('2027-10-30')).toBe('SATURDAY');
      expect(weekdayOf('2027-10-31')).toBe('SUNDAY');
      expect(weekdayOf('2027-11-01')).toBe('MONDAY');
    });

    it('stand in weeks that begin on Monday', () => {
      expect(weekOf('2027-03-28')).toEqual([
        '2027-03-22',
        '2027-03-23',
        '2027-03-24',
        '2027-03-25',
        '2027-03-26',
        '2027-03-27',
        '2027-03-28',
      ]);
      expect(weekOf('2027-10-25').at(-1)).toBe('2027-10-31');
    });

    it('fill whole weeks of a month', () => {
      const october = weeksOfMonth('2027-10-31');
      expect(october.map(([monday]) => monday)).toEqual([
        '2027-09-27',
        '2027-10-04',
        '2027-10-11',
        '2027-10-18',
        '2027-10-25',
      ]);
      // A month that needs six of them, and one that needs four.
      expect(weeksOfMonth('2027-05-01')).toHaveLength(6);
      expect(weeksOfMonth('2027-02-28')).toHaveLength(4);
    });
  },
);

describe('days and times', () => {
  it('stay in a shorter month when the month changes', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2027-03-31', -1)).toBe('2027-02-28');
    expect(addMonths('2027-12-15', 1)).toBe('2028-01-15');
    expect(addMonths('2027-01-12', 24)).toBe('2029-01-12');
  });

  it('are read from an address only if they exist', () => {
    expect(readDay('2027-02-28')).toBe('2027-02-28');
    for (const text of [undefined, '', '2027-02-29', '2027-2-3', '27-02-28', 'azi']) {
      expect(readDay(text)).toBeUndefined();
    }
    expect(readTime('09:05')).toBe('09:05');
    for (const text of [undefined, '', '9:05', '24:00', '10:60', '10:00:00']) {
      expect(readTime(text)).toBeUndefined();
    }
  });

  it('are counted in minutes', () => {
    expect(minutesOf('00:00')).toBe(0);
    expect(minutesOf('10:30')).toBe(630);
    expect(timeAt(545)).toBe('09:05');
    expect(timeAt(1439)).toBe('23:59');
  });
});
