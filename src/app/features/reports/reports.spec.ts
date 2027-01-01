import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { nextRequest, queryOf, refuse } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp, textOf } from '../../../testing/open-app';
import { CUSTOMER, WORK_REPORT } from '../../../testing/records';
import { Role, WorkReport } from '../../core/api/models';

const REPORT = '/api/v1/reports/work';

describe('the report', () => {
  beforeEach(() => {
    // Half past midnight in Romania, and still the day before in UTC.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-31T22:30:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function open(
    page = '/reports',
    { as = 'OWNER', report = WORK_REPORT }: { as?: Role; report?: WorkReport } = {},
  ): Promise<{ user: UserEvent; query: Record<string, string | null> }> {
    const user = await openApp(page, { as });
    const request = await nextRequest('GET', REPORT);
    request.flush(report);
    await screen.findByText('Lucrări terminate, după ziua lucrării. Nu arată ce s-a încasat.');
    return { user, query: queryOf(request) };
  }

  function rowsOf(table: string): string[][] {
    return within(screen.getByRole('table', { name: table }))
      .getAllByRole('row')
      .slice(1)
      .map((row) => [...row.children].map(textOf));
  }

  it('begins with this month, on the clock of the shop', async () => {
    const { query } = await open();

    expect(query).toEqual({ from: '2027-02-01', to: '2027-02-01' });
  });

  it('shows the numbers of the server and adds nothing up', async () => {
    await open();

    expect(screen.getByRole('heading', { level: 2 }).textContent).toMatch(
      /^1 februarie 2026.+12 ianuarie 2027$/,
    );
    expect(document.querySelector('.sum')?.textContent).toBe(
      '34 de lucrări terminate, 28.450,30\u00a0lei',
    );
    expect(rowsOf('Pe luni')).toEqual([
      ['decembrie 2026', '5', '12.345.678,90 lei'],
      ['ianuarie 2027', '0', '0,00 lei'],
    ]);
    expect(rowsOf('Cele mai dese lucrări')).toEqual([['Schimb ulei', '12']]);
    expect(rowsOf('Clienții cu cel mai mare total')).toEqual([
      ['Ștefan Țurcanu', '2', '640,05 lei'],
    ]);
    expect(screen.getByText('3 lucrări nu au tip.')).toBeTruthy();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it('does not say the same twice when there is only one month', async () => {
    await open('/reports', {
      report: { ...WORK_REPORT, months: WORK_REPORT.months.slice(0, 1) },
    });

    expect(screen.queryByRole('table', { name: 'Pe luni' })).toBeNull();
    expect(screen.getByRole('table', { name: 'Cele mai dese lucrări' })).toBeTruthy();
  });

  it('only says that no job has a type, for a shop that has never ticked one', async () => {
    await open('/reports', { report: { ...WORK_REPORT, types: [], jobsWithoutType: 34 } });

    expect(screen.getByRole('heading', { name: 'Cele mai dese lucrări' })).toBeTruthy();
    expect(screen.getByText('34 de lucrări nu au tip.')).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'Cele mai dese lucrări' })).toBeNull();
  });

  it('has nothing to list if nothing was finished', async () => {
    await open('/reports?period=year', {
      report: {
        ...{ from: '2026-03-01', to: '2027-02-01', jobs: 0, total: 0, jobsWithoutType: 0 },
        ...{ months: WORK_REPORT.months, types: [], customers: [] },
      },
      as: 'READ_ONLY',
    });

    expect(document.querySelector('.sum')?.textContent).toMatch(/^0 lucrări terminate, 0,00/);
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('keeps the period in the address, and begins other days with those on the page', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('radio', { name: 'Ultimele 12 luni' }));
    const year = await nextRequest('GET', REPORT);
    expect(queryOf(year)).toEqual({ from: '2026-03-01', to: '2027-02-01' });
    expect(address()).toBe('/reports?period=year');
    year.flush(WORK_REPORT);

    await user.click(screen.getByRole('radio', { name: 'Alte zile' }));
    await waitFor(() => {
      expect(address()).toBe('/reports?period=days&from=2026-03-01&to=2027-02-01');
    });
    const first = await screen.findByLabelText<HTMLInputElement>('De la');
    expect(first.value).toBe('2026-03-01');

    fireEvent.change(first, { target: { value: '2027-01-15' } });
    expect(queryOf(await nextRequest('GET', REPORT))).toEqual({
      from: '2027-01-15',
      to: '2027-02-01',
    });
  });

  it.each([
    ['?period=days&from=2025-01-01&to=2027-01-01', /cel mult un an/],
    ['?period=days&from=2027-01-01', 'Alege prima și ultima zi.'],
  ])('says why there is no report for %s, and asks for none', async (query, text) => {
    await openApp(`/reports${query}`, { as: 'OWNER' });

    expect(await screen.findByText(text)).toBeTruthy();
    TestBed.inject(HttpTestingController).expectNone(({ url }) => url === REPORT);
  });

  it('can be tried again', async () => {
    const user = await openApp('/reports', { as: 'OWNER' });
    refuse(await nextRequest('GET', REPORT), 500, 'INTERNAL_ERROR');
    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('GET', REPORT)).flush(WORK_REPORT);

    expect(await screen.findByRole('table', { name: 'Pe luni' })).toBeTruthy();
  });

  it('is there again after a look at one of its customers', async () => {
    usePhone();
    const { user } = await open('/reports?period=last-month');
    await user.click(screen.getByRole('link', { name: 'Ștefan Țurcanu' }));
    (await nextRequest('GET', '/api/v1/customers/customer-stefan')).flush(CUSTOMER);

    await user.click(await screen.findByRole('link', { name: 'Înapoi la Rapoarte' }));
    await waitFor(() => {
      expect(address()).toBe('/reports?period=last-month');
    });
    expect(await screen.findByRole('link', { name: 'Înapoi la Cont' })).toBeTruthy();
  });
});
