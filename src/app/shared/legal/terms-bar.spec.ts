import { screen, waitFor } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import {
  bodyOf,
  currentUser,
  loseConnection,
  nextRequest,
  refuse,
  sessionOf,
} from '../../../testing/api';
import { openApp, textOf } from '../../../testing/open-app';

const ACCEPT = '/api/v1/shop/terms';
const ME = '/api/v1/users/me';
const ASKED = { ...currentUser('OWNER'), termsToAccept: '2027-02-01' };
const TITLE = 'Citește și acceptă termenii pentru service';

describe('TermsBar', () => {
  const bar = () => screen.queryByRole('region', { name: TITLE });

  async function open(user = ASKED): Promise<UserEvent> {
    const events = await openApp('/account', { returning: true });
    (await nextRequest('POST', '/api/v1/auth/refresh')).flush(sessionOf(user));
    await screen.findByRole('heading', { level: 1, name: 'Cont' });
    return events;
  }

  const press = async (user: UserEvent) => {
    await user.click(await screen.findByRole('button', { name: 'Accept pentru service' }));
  };

  it('asks an owner until the terms are accepted, and keeps nobody from working', async () => {
    const user = await open();
    expect(textOf(await screen.findByRole('region', { name: TITLE }))).toContain(
      'Până atunci poți lucra ca de obicei.',
    );
    expect(screen.getByRole('button', { name: 'Ieși din cont' })).toBeTruthy();
    await press(user);

    const accept = await nextRequest('PUT', ACCEPT);
    expect(bodyOf(accept)).toEqual({ version: '2027-02-01' });
    accept.flush(null, { status: 204, statusText: 'No Content' });
    (await nextRequest('GET', ME)).flush(currentUser('OWNER'));
    await waitFor(() => {
      expect(bar()).toBeNull();
      expect(document.querySelector('ion-toast')?.message).toBe(
        'Ai acceptat termenii în numele service-ului.',
      );
    });
  });

  it('is not there for anybody whom the server does not ask', async () => {
    await open(currentUser('MECHANIC') as typeof ASKED);

    expect(bar()).toBeNull();
  });

  it('asks again when another text counts by now, and says why', async () => {
    const user = await open();
    await press(user);
    refuse(await nextRequest('PUT', ACCEPT), 409, 'STALE_VERSION');
    (await nextRequest('GET', ME)).flush({ ...ASKED, termsToAccept: '2027-03-01' });

    expect(textOf(await screen.findByRole('alert'))).toContain('Textele s-au schimbat');
    await press(user);
    expect(bodyOf(await nextRequest('PUT', ACCEPT))).toEqual({ version: '2027-03-01' });
  });

  it('stays after a lost connection, and can be pressed again', async () => {
    const user = await open();
    await press(user);
    loseConnection(await nextRequest('PUT', ACCEPT));

    expect(textOf(await screen.findByRole('alert'))).toContain('Nu ajungem la server');
    await press(user);
    expect(await nextRequest('PUT', ACCEPT)).toBeTruthy();
  });
});
