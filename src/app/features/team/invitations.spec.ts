import { screen, waitFor, within } from '@testing-library/dom';
import { bodyOf, loseConnection, nextRequest, queryOf, refuse } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp, textOf } from '../../../testing/open-app';
import { pageOf, TEAM } from '../../../testing/records';
import { Invitation } from '../../core/api/models';

const USERS = '/api/v1/users';
const INVITATIONS = '/api/v1/invitations';

const ELENA: Invitation = {
  id: 'invitation-elena',
  email: 'elena@atelier-nord.test',
  role: 'READ_ONLY',
  createdAt: '2026-12-18T10:00:00Z',
  expiresAt: '2026-12-25T10:00:00Z',
};
const ANDREI: Invitation = {
  id: 'invitation-andrei',
  email: 'andrei@atelier-nord.test',
  role: 'MECHANIC',
  createdAt: '2026-12-10T10:00:00Z',
  expiresAt: '2026-12-17T10:00:00Z',
};

async function findToast(message: string): Promise<void> {
  await waitFor(() => {
    expect(document.querySelector('ion-toast')?.message).toBe(message);
  });
}

describe('InviteForm', () => {
  async function invite(email: string) {
    const user = await openApp('/team/new', { as: 'OWNER' });
    await user.type(await screen.findByLabelText('Email'), email);
    await user.click(screen.getByRole('radio', { name: /^Doar vizualizare/ }));
    await user.click(screen.getByRole('button', { name: 'Trimite invitația' }));
    return user;
  }

  it('invites someone and shows the invitation in the team', async () => {
    await invite(' elena@atelier-nord.test');
    const request = await nextRequest('POST', INVITATIONS);
    expect(bodyOf(request)).toEqual({ email: 'elena@atelier-nord.test', role: 'READ_ONLY' });
    request.flush(ELENA);

    (await nextRequest('GET', USERS)).flush(TEAM);
    (await nextRequest('GET', INVITATIONS)).flush(pageOf([ELENA]));
    expect(address()).toBe('/team');
    expect(await screen.findByText('elena@atelier-nord.test')).toBeTruthy();
    await findToast('Invitația pleacă spre elena@atelier-nord.test.');
  });

  it('says so if the address belongs to someone in the team', async () => {
    await invite('vlad@atelier-nord.test');
    refuse(await nextRequest('POST', INVITATIONS), 409, 'EMAIL_TAKEN', {
      fields: { email: 'TAKEN' },
    });

    expect(await screen.findByText('Cineva din echipă are deja acest email.')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Email').value).toBe('vlad@atelier-nord.test');
  });

  it('says in hours how long the limit of a day still lasts', async () => {
    await invite('elena@atelier-nord.test');
    refuse(await nextRequest('POST', INVITATIONS), 429, 'RATE_LIMITED', {
      headers: { 'Retry-After': '75601' },
    });

    expect(textOf(await screen.findByRole('alert'))).toBe(
      'Prea multe cereri într-un timp scurt. Încearcă din nou peste 22 de ore.',
    );
  });

  it('says that sending it again does no harm after a lost answer', async () => {
    await invite('elena@atelier-nord.test');
    loseConnection(await nextRequest('POST', INVITATIONS));

    expect(textOf(await screen.findByRole('alert'))).toContain('merge doar ultima invitație');
  });
});

describe('InvitationList', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T08:00:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function openTeam(invitations: readonly Invitation[]) {
    const user = await openApp('/team', { as: 'OWNER' });
    (await nextRequest('GET', USERS)).flush(TEAM);
    const list = await nextRequest('GET', INVITATIONS);
    expect(queryOf(list)).toEqual({ page: '0', size: '100' });
    list.flush(pageOf(invitations));
    return user;
  }

  it('shows who has not accepted yet, and whose link has expired', async () => {
    await openTeam([ELENA, ANDREI]);

    await screen.findByRole('heading', { name: 'Invitații trimise' });
    const rows = within(screen.getAllByRole('table')[1]).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell').slice(0, 3).map(textOf))).toEqual([
      ['elena@atelier-nord.test', 'Doar vizualizare', 'Merge până pe 25 dec. 2026'],
      ['andrei@atelier-nord.test', 'Mecanic', 'A expirat pe 17 dec. 2026'],
    ]);
  });

  it('takes no room when nobody is invited', async () => {
    await openTeam([]);

    await screen.findByText('Vlad Stănescu');
    expect(screen.queryByRole('heading', { name: 'Invitații trimise' })).toBeNull();
  });

  it('sends an invitation again with the same role', async () => {
    const user = await openTeam([ANDREI]);
    await user.click(
      await screen.findByRole('button', {
        name: 'Trimite din nou invitația pentru andrei@atelier-nord.test',
      }),
    );

    const again = await nextRequest('POST', INVITATIONS);
    expect(bodyOf(again)).toEqual({ email: 'andrei@atelier-nord.test', role: 'MECHANIC' });
    again.flush(ANDREI);
    (await nextRequest('GET', INVITATIONS)).flush(
      pageOf([{ ...ANDREI, expiresAt: '2026-12-27T10:00:00Z' }]),
    );

    expect(await screen.findByText('Merge până pe 27 dec. 2026')).toBeTruthy();
    await findToast(
      'Invitația pleacă din nou spre andrei@atelier-nord.test. Merge doar linkul nou.',
    );
  });

  it('withdraws one after a question, in a menu on a phone', async () => {
    usePhone();
    const user = await openTeam([ELENA]);
    await user.click(
      await screen.findByRole('button', {
        name: 'Mai multe acțiuni pentru elena@atelier-nord.test',
      }),
    );
    const menu = await screen.findByRole('dialog', { name: 'elena@atelier-nord.test' });
    await user.click(within(menu).getByRole('button', { name: 'Retrage' }));
    const question = await screen.findByRole('alertdialog', {
      name: 'Retragi invitația pentru elena@atelier-nord.test?',
    });
    expect(textOf(question)).toContain('Linkul din email nu mai merge.');
    await user.click(within(question).getByRole('button', { name: 'Retrage' }));

    (await nextRequest('DELETE', `${INVITATIONS}/invitation-elena`)).flush(null);
    (await nextRequest('GET', INVITATIONS)).flush(pageOf<Invitation>([]));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Invitații trimise' })).toBeNull();
    });
    await findToast('Invitația pentru elena@atelier-nord.test a fost retrasă.');
  });

  it('says why something could not be done', async () => {
    const user = await openTeam([ELENA]);
    await user.click(
      await screen.findByRole('button', { name: /^Retrage invitația pentru elena/ }),
    );
    const question = await screen.findByRole('alertdialog');
    await user.click(within(question).getByRole('button', { name: 'Retrage' }));
    refuse(
      await nextRequest('DELETE', `${INVITATIONS}/invitation-elena`),
      404,
      'INVITATION_NOT_FOUND',
    );

    // Accepted in the meantime, so the list is an old one.
    (await nextRequest('GET', INVITATIONS)).flush(pageOf([ANDREI]));

    expect(await screen.findByText('andrei@atelier-nord.test')).toBeTruthy();
    expect(screen.queryByText('elena@atelier-nord.test')).toBeNull();
    expect(textOf(screen.getByRole('alert'))).toContain('Invitația nu mai există.');
  });

  it('can be loaded again without the team', async () => {
    const user = await openApp('/team', { as: 'OWNER' });
    (await nextRequest('GET', USERS)).flush(TEAM);
    loseConnection(await nextRequest('GET', INVITATIONS));
    expect(await screen.findByText('Vlad Stănescu')).toBeTruthy();

    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('GET', INVITATIONS)).flush(pageOf([ELENA]));

    expect(await screen.findByText('elena@atelier-nord.test')).toBeTruthy();
  });
});
