import { TestRequest } from '@angular/common/http/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/dom';
import { loseConnection, nextRequest, queryOf } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp } from '../../../testing/open-app';
import { NO_RECORDS, pageOf, RECORD, TEAM } from '../../../testing/records';
import { Role } from '../../core/api/models';

const RECORDS = '/api/v1/service-records';
const USERS = '/api/v1/users';

describe('ServiceRecordList', () => {
  function nextSearch(): Promise<TestRequest> {
    return nextRequest('GET', RECORDS);
  }

  async function open(query = '', as: Role = 'OWNER') {
    const user = await openApp(`/service-records${query}`, { as });
    if (as === 'OWNER') {
      (await nextRequest('GET', USERS)).flush(TEAM);
    }
    return user;
  }

  /** A date picker reports the whole day at once. */
  function pickDay(label: string, day: string): void {
    const input = screen.getByLabelText<HTMLInputElement>(label);
    fireEvent.change(input, { target: { value: day } });
  }

  it('shows all the work of the shop, newest first', async () => {
    await open();
    const search = await nextSearch();
    expect(queryOf(search)).toEqual({
      sort: 'SERVICE_DATE',
      direction: 'DESC',
      page: '0',
      size: '20',
    });
    search.flush(pageOf([RECORD]));

    const row = await screen.findByRole('row', { name: /CJ 12 STF/ });
    expect(within(row).getByText('Dacia Logan MCV')).toBeTruthy();
    expect(within(row).getByText('Vlad Stănescu')).toBeTruthy();
    expect(within(row).getByText('142.380 km')).toBeTruthy();
    expect(within(row).getByText('640,00 lei')).toBeTruthy();
    const link = within(row).getByRole('link', { name: 'Schimb ulei și filtre' });
    expect(link.getAttribute('href')).toBe('/service-records/record-oil');
  });

  it('narrows the list to a period and a colleague, and keeps both in the address', async () => {
    const user = await open('?page=3');
    (await nextSearch()).flush(pageOf([RECORD], { page: 2, totalItems: 41 }));
    await screen.findByRole('table');

    pickDay('De la', '2026-12-01');
    expect(queryOf(await nextSearch())).toMatchObject({ from: '2026-12-01', page: '0' });
    pickDay('Până la', '2026-12-31');
    expect(queryOf(await nextSearch())).toMatchObject({ from: '2026-12-01', to: '2026-12-31' });
    await user.selectOptions(screen.getByLabelText('Cine a lucrat'), 'user-vlad');

    expect(queryOf(await nextSearch())).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-31',
      mechanicId: 'user-vlad',
    });
    expect(address()).toBe('/service-records?from=2026-12-01&to=2026-12-31&mechanicId=user-vlad');
  });

  it('says how far the work is, and narrows the list to one status', async () => {
    const user = await open();
    (await nextSearch()).flush(pageOf([{ ...RECORD, status: 'IN_PROGRESS' as const }]));
    const row = await screen.findByRole('row', { name: /CJ 12 STF/ });
    expect(within(row).getByText('În lucru')).toBeTruthy();

    await user.selectOptions(screen.getByLabelText('Stare'), 'INVOICED');

    expect(queryOf(await nextSearch())).toMatchObject({ status: 'INVOICED', page: '0' });
    expect(address()).toBe('/service-records?status=INVOICED');
  });

  it('does not send a status that someone has made up in the address', async () => {
    await open('?status=PAINTED');

    expect(queryOf(await nextSearch())).not.toHaveProperty('status');
  });

  it('never asks for a period that ends before it starts', async () => {
    await open('?from=2026-12-01&to=2026-12-31');
    (await nextSearch()).flush(pageOf([RECORD]));
    await screen.findByRole('table');

    pickDay('Până la', '2026-11-15');

    const search = queryOf(await nextSearch());
    expect(search).toMatchObject({ to: '2026-11-15' });
    expect(search).not.toHaveProperty('from');
  });

  it('waits until a year is typed in full', async () => {
    await open();
    (await nextSearch()).flush(pageOf([RECORD]));
    await screen.findByRole('table');

    pickDay('De la', '0202-12-01');

    expect(address()).toBe('/service-records');
  });

  it('ignores dates in the address that are none', async () => {
    await open('?from=yesterday&to=2026-13-45');

    expect(queryOf(await nextSearch())).toEqual({
      sort: 'SERVICE_DATE',
      direction: 'DESC',
      page: '0',
      size: '20',
    });
  });

  it.each([
    ['?from=2026-02-31', 'a day that does not exist'],
    ['?from=2026-12-10&to=2026-12-01', 'a period that ends before it starts'],
  ])('does not ask the API for %s, %s', async (query) => {
    await open(query);

    const { from, to } = queryOf(await nextSearch());
    expect(from).not.toBe('2026-02-31');
    expect(Boolean(from && to)).toBe(false);
  });

  it('says that a colleague is deactivated', async () => {
    await open();

    expect(await screen.findByRole('option', { name: 'Mihai Rusu (dezactivat)' })).toBeTruthy();
  });

  it.each(['MECHANIC', 'READ_ONLY'] as const)(
    'says to a %s whose work a link has singled out',
    async (role) => {
      await open('?mechanicId=user-vlad', role);
      (await nextSearch()).flush(pageOf([RECORD]));
      await screen.findByRole('table');

      const select = screen.getByLabelText<HTMLSelectElement>('Cine a lucrat');
      expect(select.selectedOptions[0].textContent.trim()).toBe('Vlad Stănescu');
    },
  );

  it('still names the filter when the colleague has left the team', async () => {
    await open('?mechanicId=user-gone');

    const select = await screen.findByLabelText<HTMLSelectElement>('Cine a lucrat');
    await waitFor(() => {
      expect(select.selectedOptions[0].textContent.trim()).toBe('Un coleg');
    });
  });

  it('offers a mechanic their own work and never asks for the team', async () => {
    const user = await open('', 'MECHANIC');
    (await nextSearch()).flush(pageOf([RECORD]));

    await user.selectOptions(await screen.findByLabelText('Cine a lucrat'), 'user-ioana');

    expect(queryOf(await nextSearch())).toMatchObject({ mechanicId: 'user-ioana' });
  });

  it('offers someone who may only look neither a colleague nor a new work order', async () => {
    await open('', 'READ_ONLY');
    (await nextSearch()).flush(pageOf([RECORD]));

    await screen.findByRole('table');
    expect(screen.queryByLabelText('Cine a lucrat')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Lucrare nouă' })).toBeNull();
  });

  it('says that the colleagues could not be loaded, and tries again', async () => {
    const user = await openApp('/service-records', { as: 'OWNER' });
    loseConnection(await nextRequest('GET', USERS));

    expect(await screen.findByText(/Nu am putut încărca lista de colegi/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('GET', USERS)).flush(TEAM);

    expect(await screen.findByLabelText('Cine a lucrat')).toBeTruthy();
  });

  it('tells filters without a result apart from a shop without work', async () => {
    const user = await open('?from=2026-12-01&mechanicId=user-vlad');
    (await nextSearch()).flush(pageOf([RECORD]));
    await user.type(await screen.findByRole('searchbox'), 'turbo{Enter}');
    const search = await nextSearch();
    expect(queryOf(search)).toMatchObject({ q: 'turbo', mechanicId: 'user-vlad' });
    expect(address()).toBe('/service-records?from=2026-12-01&mechanicId=user-vlad');
    search.flush(NO_RECORDS);

    await screen.findByRole('heading', { name: 'Nicio lucrare nu se potrivește' });
    await user.click(screen.getByRole('button', { name: 'Arată toate lucrările' }));

    const all = await nextSearch();
    expect(queryOf(all)).not.toHaveProperty('q');
    expect(screen.queryByRole('heading', { name: 'Nicio lucrare încă' })).toBeNull();
    all.flush(NO_RECORDS);
    expect(address()).toBe('/service-records');
    expect(await screen.findByRole('heading', { name: 'Nicio lucrare încă' })).toBeTruthy();
  });

  it('sorts by the total', async () => {
    const user = await open();
    (await nextSearch()).flush(pageOf([RECORD]));

    await user.click(await screen.findByRole('button', { name: 'Total' }));

    expect(queryOf(await nextSearch())).toMatchObject({ sort: 'TOTAL', direction: 'DESC' });
  });

  it('folds the filters away on a phone but says how many there are', async () => {
    usePhone();
    const user = await open('?from=2026-12-01&to=2026-12-31&mechanicId=user-vlad');
    (await nextSearch()).flush(pageOf([RECORD]));

    expect(await screen.findByRole('link', { name: 'Schimb ulei și filtre' })).toBeTruthy();
    expect(screen.getByText('CJ 12 STF')).toBeTruthy();
    expect(screen.queryByLabelText('De la')).toBeNull();
    const toggle = screen.getByRole('button', { name: 'Filtre (2)' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await user.click(toggle);

    expect((await screen.findByLabelText<HTMLInputElement>('De la')).value).toBe('2026-12-01');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('explains a failure and loads again', async () => {
    const user = await open();
    loseConnection(await nextSearch());

    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    (await nextSearch()).flush(pageOf([RECORD]));

    expect(await screen.findByRole('table')).toBeTruthy();
  });
});
