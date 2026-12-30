import { TestBed } from '@angular/core/testing';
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
import { FakeOutbox, NEW_JOB } from '../../../testing/fake-outbox';
import { address, mistakeIn, openApp, textOf } from '../../../testing/open-app';
import { Role } from '../../core/api/models';
import { OUTBOX } from '../../core/device/outbox';

const DELETION = '/api/v1/users/me/deletion';
const PASSWORD = 'correct horse battery';

describe('DeletionForm', () => {
  async function open(as: Role = 'MECHANIC'): Promise<UserEvent> {
    const user = await openApp('/account', { as });
    await user.click(await screen.findByRole('link', { name: 'Șterge contul' }));
    await screen.findByRole('heading', { name: 'Șterge contul', level: 1 });
    return user;
  }

  async function answer(user: UserEvent, button: string): Promise<void> {
    const question = await screen.findByRole('alertdialog', { name: 'Îți ștergi contul?' });
    expect(question.textContent).toContain('ioana@atelier-nord.test');
    await user.click(within(question).getByRole('button', { name: button }));
  }

  async function send(user: UserEvent): Promise<void> {
    await user.type(screen.getByLabelText('Parola actuală'), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Șterge contul' }));
    await answer(user, 'Șterge contul');
  }

  it.each<Role>(['OWNER', 'MECHANIC', 'READ_ONLY'])(
    'lets a person with the role %s delete their account, and says that it is done',
    async (role) => {
      const user = await open(role);
      await send(user);

      const request = await nextRequest('POST', DELETION);
      expect(bodyOf(request)).toEqual({ currentPassword: PASSWORD });
      request.flush(null, { status: 204, statusText: 'Gone' });

      expect(await screen.findByText('Contul tău a fost șters.')).toBeTruthy();
      expect(address()).toBe('/sign-in');
      expect(localStorage.getItem('carservice.session')).toBeNull();
    },
  );

  it('says first what goes and what stays under which name', async () => {
    await open();

    const main = textOf(screen.getByRole('main'));
    expect(main).toContain('Numele, emailul și parola ta.');
    expect(main).toContain('În locul numelui tău scrie „Cont șters”.');
    expect(main).not.toContain('singurul proprietar');
  });

  it('does nothing after a no, and keeps the password', async () => {
    const user = await open();
    await user.type(screen.getByLabelText('Parola actuală'), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Șterge contul' }));
    await answer(user, 'Renunță');

    await user.click(await screen.findByRole('button', { name: 'Șterge contul' }));
    await answer(user, 'Șterge contul');
    expect(bodyOf(await nextRequest('POST', DELETION))).toEqual({ currentPassword: PASSWORD });
  });

  it('puts a wrong password next to its field', async () => {
    const user = await open();
    await send(user);
    refuse(await nextRequest('POST', DELETION), 400, 'VALIDATION_FAILED', {
      fields: { currentPassword: 'INCORRECT_PASSWORD' },
    });

    await waitFor(() => {
      expect(mistakeIn(screen.getByLabelText('Parola actuală'))).toBeTruthy();
    });
    expect(address()).toBe('/account/delete');
  });

  it('leads the last owner to closing the shop', async () => {
    const user = await open('OWNER');
    expect(textOf(screen.getByRole('main'))).toContain('Dacă ești singurul proprietar activ');
    expect(screen.queryByRole('link', { name: 'Închide contul service-ului' })).toBeNull();
    await send(user);
    refuse(await nextRequest('POST', DELETION), 409, 'LAST_OWNER');

    expect(textOf(await screen.findByRole('alert'))).toContain('Ești singurul proprietar activ.');
    const close = screen.getByRole('link', { name: 'Închide contul service-ului' });
    expect(close.getAttribute('href')).toBe('/shop/close');
  });

  it('ends on the page for signing in when only the answer was lost', async () => {
    const user = await open();
    await send(user);
    loseConnection(await nextRequest('POST', DELETION));
    expect(textOf(await screen.findByRole('alert'))).toContain('Nu știm dacă s-a șters.');

    await user.click(screen.getByRole('button', { name: 'Șterge contul' }));
    await answer(user, 'Șterge contul');
    refuse(await nextRequest('POST', DELETION), 401, 'UNAUTHENTICATED');
    refuse(await nextRequest('POST', '/api/v1/auth/refresh'), 401, 'SESSION_ENDED');

    expect(await screen.findByRole('heading', { name: 'Intră în cont' })).toBeTruthy();
  });

  it('says on a phone what has not been sent and goes with it', async () => {
    const outbox = new FakeOutbox();
    outbox.entries.set([NEW_JOB]);
    TestBed.overrideProvider(OUTBOX, { useValue: outbox });
    await open();

    expect(
      screen.getByText(/^Nu s-au trimis încă de pe acest telefon: 1 lucrare sau poză\./),
    ).toBeTruthy();
  });
});

describe('DeletionInfo', () => {
  it('explains it to anyone, names the app and leads there after signing in', async () => {
    const user = await openApp('/delete-account');
    await screen.findByRole('heading', { name: 'Cum îți ștergi contul CarService' });

    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Intră în cont' }));
    await user.type(await screen.findByLabelText('Email'), 'ioana@atelier-nord.test');
    await user.type(screen.getByLabelText('Parolă'), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Intră în cont' }));
    (await nextRequest('POST', '/api/v1/auth/login')).flush(sessionOf(currentUser('MECHANIC')));

    expect(await screen.findByRole('heading', { name: 'Șterge contul', level: 1 })).toBeTruthy();
    expect(address()).toBe('/account/delete');
  });

  it('leads there at once whoever is signed in', async () => {
    await openApp('/delete-account', { as: 'READ_ONLY' });

    const way = await screen.findByRole('link', { name: 'Mergi la ștergerea contului' });
    expect(way.getAttribute('href')).toBe('/account/delete');
  });
});
