import { screen, waitFor, within } from '@testing-library/dom';
import { loseConnection, nextRequest, queryOf } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp, textOf } from '../../../testing/open-app';
import { IOANA, pageOf, TEAM } from '../../../testing/records';

const USERS = '/api/v1/users';

describe('TeamList', () => {
  it('lists everyone with their role, and who can no longer sign in', async () => {
    await openApp('/team', { as: 'OWNER' });
    const list = await nextRequest('GET', USERS);
    expect(queryOf(list)).toEqual({ sort: 'FULL_NAME', direction: 'ASC', page: '0', size: '20' });
    list.flush(TEAM);

    const rows = (await screen.findAllByRole('row')).slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell').map(textOf))).toEqual([
      ['Ioana Șerban (tu)', 'ioana@atelier-nord.test', 'Proprietar', 'Activ', '2 mar. 2026'],
      ['Mihai Rusu', 'mihai@atelier-nord.test', 'Mecanic', 'Dezactivat', '2 mar. 2026'],
      ['Vlad Stănescu', 'vlad@atelier-nord.test', 'Mecanic', 'Activ', '2 mar. 2026'],
    ]);
    expect(screen.getByRole('link', { name: 'Invită un coleg' }).getAttribute('href')).toBe(
      '/team/new',
    );
  });

  it('sorts by the day someone was added, newest first', async () => {
    const user = await openApp('/team', { as: 'OWNER' });
    (await nextRequest('GET', USERS)).flush(TEAM);

    await user.click(await screen.findByRole('button', { name: 'Adăugat' }));

    const sorted = await nextRequest('GET', USERS);
    expect(queryOf(sorted)).toMatchObject({ sort: 'CREATED_AT', direction: 'DESC' });
    expect(address()).toBe('/team?sort=CREATED_AT&direction=DESC');
  });

  it('opens a colleague from anywhere in the row', async () => {
    const user = await openApp('/team', { as: 'OWNER' });
    (await nextRequest('GET', USERS)).flush(TEAM);

    await user.click(await screen.findByText('vlad@atelier-nord.test'));

    await waitFor(() => {
      expect(address()).toBe('/team/user-vlad');
    });
  });

  it('suggests adding someone to an owner who works alone', async () => {
    await openApp('/team', { as: 'OWNER' });
    (await nextRequest('GET', USERS)).flush(pageOf([IOANA]));

    expect(await screen.findByText(/Deocamdată ești doar tu/)).toBeTruthy();
  });

  it('says what went wrong and tries again', async () => {
    const user = await openApp('/team', { as: 'OWNER' });
    loseConnection(await nextRequest('GET', USERS));

    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('GET', USERS)).flush(TEAM);

    expect(await screen.findByText('Vlad Stănescu')).toBeTruthy();
  });

  it('is a list of links on a phone', async () => {
    usePhone();
    await openApp('/team', { as: 'OWNER' });
    (await nextRequest('GET', USERS)).flush(TEAM);

    const mihai = await screen.findByRole('link', { name: /Mihai Rusu/ });
    expect(mihai.getAttribute('href')).toBe('/team/user-mihai');
    expect(textOf(mihai)).toContain('Dezactivat');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it.each(['MECHANIC', 'READ_ONLY'] as const)('is closed to %s', async (role) => {
    await openApp('/team', { as: role });

    expect(await screen.findByRole('heading', { name: 'Nu ai acces aici' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Echipă' })).toBeNull();
  });
});
