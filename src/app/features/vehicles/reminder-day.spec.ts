import { NoticeKind } from '../../core/api/models';
import { reminderDay } from './reminder-day';

describe('the day on which a customer is reminded', () => {
  it.each<[string, Exclude<NoticeKind, 'APPOINTMENT'>, string, string, string | undefined]>([
    ['a paper, a month before', 'INSPECTION', '2027-03-04', '2027-01-04', '2027-02-02'],
    ['a paper that was typed in late', 'INSURANCE', '2027-01-27', '2027-01-12', '2027-01-12'],
    ['a paper between the two reminders', 'ROAD_TAX', '2027-01-26', '2027-01-12', '2027-01-19'],
    ['a paper in its last week', 'INSPECTION', '2027-01-19', '2027-01-12', '2027-01-12'],
    ['a paper on its last day', 'INSPECTION', '2027-01-12', '2027-01-12', '2027-01-12'],
    ['a paper that has expired', 'INSPECTION', '2027-01-11', '2027-01-12', undefined],
    ['a paper, on the Monday after', 'INSPECTION', '2027-03-02', '2027-01-04', '2027-02-01'],
    ['work, two weeks before', 'MAINTENANCE', '2027-02-02', '2027-01-04', '2027-01-19'],
    ['work that is overdue', 'MAINTENANCE', '2026-12-13', '2027-01-12', '2027-01-12'],
    ['work that is overdue for long', 'MAINTENANCE', '2026-12-12', '2027-01-12', undefined],
  ])('is right for %s', (_case, kind, dueOn, today, expected) => {
    expect(reminderDay(kind, dueOn, today)).toBe(expected);
  });
});
