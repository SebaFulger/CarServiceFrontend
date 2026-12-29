import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import {
  bodyOf,
  currentUser,
  loseConnection,
  nextRequest,
  refuse,
  sessionOf,
} from '../../../testing/api';
import { watchDownloads } from '../../../testing/downloads';
import { address, mistakeIn, openApp, textOf } from '../../../testing/open-app';

const CLOSURE = '/api/v1/shop/closure';
const CLOSED = { erasedAfter: '2027-01-29T10:00:00Z' };
const PASSWORD = 'correct horse battery';

describe('ClosingForm', () => {
  async function open(): Promise<UserEvent> {
    const user = await openApp('/shop/close', { as: 'OWNER' });
    await screen.findByRole('heading', { name: 'Închide contul service-ului' });
    return user;
  }

  async function answer(user: UserEvent, button: string): Promise<void> {
    const question = await screen.findByRole('alertdialog');
    expect(textOf(question)).toContain('Închizi contul pentru Atelier Nord?');
    await user.click(within(question).getByRole('button', { name: button }));
  }

  async function send(user: UserEvent): Promise<void> {
    await user.type(screen.getByLabelText('Parola actuală'), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Închide contul' }));
    await answer(user, 'Închide contul');
  }

  it('offers the tables first', async () => {
    const saved = watchDownloads();
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'Descarcă lucrările' }));
    (await nextRequest('GET', '/api/v1/exports/service-records.csv')).flush(new Blob(['Data']));

    await waitFor(() => {
      expect(saved).toHaveLength(1);
    });
    expect(screen.getByRole('button', { name: 'Descarcă clienții' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Descarcă mașinile' })).toBeTruthy();
  });

  it('asks once more, and does nothing after a no', async () => {
    const user = await open();
    await user.type(screen.getByLabelText('Parola actuală'), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Închide contul' }));
    await answer(user, 'Renunță');

    const again = await screen.findByRole('button', { name: 'Închide contul' });
    expect(screen.getByLabelText<HTMLInputElement>('Parola actuală').value).toBe(PASSWORD);
    // The page is not taken for saved, so the button still works.
    await user.click(again);
    await answer(user, 'Închide contul');
    expect(bodyOf(await nextRequest('POST', CLOSURE))).toEqual({ currentPassword: PASSWORD });
  });

  it('ends in every tab at the sign-in, which says until when there is a way back', async () => {
    const told = vi.fn();
    new BroadcastChannel('carservice.session').addEventListener('message', ({ data }) => {
      told(data);
    });
    const user = await open();
    await send(user);
    (await nextRequest('POST', CLOSURE)).flush(CLOSED);

    await screen.findByRole('heading', { name: 'Intră în cont' });
    expect(textOf(screen.getByRole('status'))).toContain(
      'Contul service-ului este închis. Până pe 29 ian. 2027 îl putem redeschide',
    );
    expect(address()).toBe('/sign-in');
    expect(localStorage.getItem('carservice.session')).toBeNull();
    expect(told).toHaveBeenLastCalledWith({
      type: 'closed',
      reason: 'shop-closed',
      sessionId: 'session-of-user-ioana',
      ...CLOSED,
    });
  });

  it('is told by another tab, whatever page is open here', async () => {
    await openApp('/customers/customer-stefan/edit', { as: 'MECHANIC' });
    await screen.findByRole('heading', { name: 'Modifică clientul' });
    new BroadcastChannel('carservice.session').postMessage({
      type: 'closed',
      reason: 'shop-closed',
      sessionId: 'session-of-user-ioana',
      ...CLOSED,
    });

    await screen.findByRole('heading', { name: 'Intră în cont' });
    expect(textOf(screen.getByRole('status'))).toContain('Până pe 29 ian. 2027');
    // Nothing leads back to a page of a closed shop.
    expect(address()).toBe('/sign-in');
  });

  it('puts a wrong password next to its field', async () => {
    const user = await open();
    await send(user);
    refuse(await nextRequest('POST', CLOSURE), 400, 'VALIDATION_FAILED', {
      fields: { currentPassword: 'INCORRECT_PASSWORD' },
    });

    const password = screen.getByLabelText<HTMLInputElement>('Parola actuală');
    await waitFor(() => {
      expect(mistakeIn(password)).toBe('Parola actuală nu este corectă.');
    });
    expect(password.value).toBe(PASSWORD);
  });

  it('does not claim to know what happened when the answer got lost', async () => {
    const user = await open();
    await send(user);
    loseConnection(await nextRequest('POST', CLOSURE));

    expect(textOf(await screen.findByRole('alert'))).toContain('Nu știm dacă s-a închis.');
    expect(screen.getByRole('button', { name: 'Închide contul' })).toBeTruthy();
  });

  it('lets someone from another shop sign in afterwards, without the old notice', async () => {
    const user = await open();
    await send(user);
    (await nextRequest('POST', CLOSURE)).flush(CLOSED);
    await user.type(await screen.findByLabelText('Email'), 'vlad@alt-atelier.test');
    await user.type(screen.getByLabelText('Parolă'), 'parola{Enter}');
    (await nextRequest('POST', '/api/v1/auth/login')).flush(
      sessionOf({ ...currentUser(), id: 'user-vlad' }, 'token-of-vlad'),
    );

    await waitFor(() => {
      expect(address()).toBe('/vehicles');
    });
  });
});
