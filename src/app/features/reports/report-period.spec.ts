import { chosenDays, daysOf, readPeriodName } from './report-period';

describe('the period of a report', () => {
  it.each([
    ['month', '2027-01-12', '2027-01-01', '2027-01-12'],
    ['month', '2027-01-01', '2027-01-01', '2027-01-01'],
    ['last-month', '2027-01-12', '2026-12-01', '2026-12-31'],
    ['last-month', '2027-03-31', '2027-02-01', '2027-02-28'],
    ['last-month', '2028-03-31', '2028-02-01', '2028-02-29'],
    ['year', '2027-01-12', '2026-02-01', '2027-01-12'],
    ['year', '2027-12-31', '2027-01-01', '2027-12-31'],
    // 365 days between both ends are the most that the server allows.
    ['year', '2028-02-29', '2027-03-01', '2028-02-29'],
  ] as const)('of %s on %s is from %s to %s', (period, today, from, to) => {
    expect(daysOf(period, today)).toEqual({ from, to });
  });

  it.each([
    ['2026-01-12', '2027-01-12', { from: '2026-01-12', to: '2027-01-12' }],
    ['2026-01-11', '2027-01-12', 'too-long'],
    ['2027-01-12', '2027-01-12', { from: '2027-01-12', to: '2027-01-12' }],
    ['2027-01-13', '2027-01-12', 'incomplete'],
    ['2027-02-30', '2027-03-12', 'incomplete'],
    [undefined, '2027-03-12', 'incomplete'],
    ['2027-03-12', undefined, 'incomplete'],
  ])('from %s to %s is %o', (from, to, days) => {
    expect(chosenDays(from, to)).toEqual(days);
  });

  it('is this month if the address says something else', () => {
    expect(readPeriodName('decade')).toBe('month');
    expect(readPeriodName('year')).toBe('year');
  });
});
