import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { bodyOf, currentUser, loseConnection, nextRequest, refuse } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp, textOf } from '../../../testing/open-app';
import { Role } from '../../core/api/models';
import { APP_LOCK, AppLock } from '../../core/device/app-lock';
import { APP_NOTIFICATIONS, AppNotifications } from '../../core/device/app-notifications';

const LOGOUT = '/api/v1/auth/logout';
const ME = '/api/v1/users/me';
const EMAIL = `${ME}/email-change`;
const PASSWORD = `${ME}/password`;

describe('Account', () => {
  it('shows who is signed in', async () => {
    await openApp('/account', { as: 'READ_ONLY' });

    await screen.findByRole('heading', { name: 'Cont' });
    expect(screen.getAllByRole('definition').map(textOf)).toEqual([
      'Ioana Șerban',
      'ioana@atelier-nord.test',
      'Doar vizualizare',
    ]);
  });

  it('changes the language and the theme of this device', async () => {
    const user = await openApp('/account', { as: 'MECHANIC' });
    await user.click(await screen.findByRole('radio', { name: 'Întunecat' }));
    await waitFor(() => {
      expect(document.documentElement.dataset['theme']).toBe('dark');
    });

    await user.click(screen.getByRole('radio', { name: 'English' }));

    expect(await screen.findByRole('heading', { name: 'Account' })).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Dark' }).checked).toBe(true);
  });

  it.each<[Role, string[]]>([
    ['OWNER', ['/customers', '/due', '/reports', '/job-templates', '/team', '/audit-log', '/shop']],
    ['MECHANIC', ['/customers', '/due', '/shop']],
    ['READ_ONLY', ['/customers', '/due', '/reports', '/shop']],
  ])('leads %s to what the menu of a phone has no room for', async (as, pages) => {
    usePhone();
    await openApp('/account', { as });

    const more = await screen.findByRole('navigation', { name: 'Alte pagini' });
    const links = within(more).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(pages);
  });

  it('does not repeat the menu of a desktop', async () => {
    await openApp('/account', { as: 'OWNER' });

    await screen.findByRole('heading', { level: 1, name: 'Cont' });
    expect(screen.queryByRole('navigation', { name: 'Alte pagini' })).toBeNull();
  });

  it('signs out', async () => {
    const user = await openApp('/account', { as: 'MECHANIC' });
    await user.click(await screen.findByRole('button', { name: 'Ieși din cont' }));
    expect(await screen.findByRole('button', { name: 'Se iese din cont…' })).toBeTruthy();
    (await nextRequest('POST', LOGOUT)).flush(null, { status: 204, statusText: 'Gone' });

    expect(await screen.findByRole('heading', { name: 'Intră în cont' })).toBeTruthy();
    expect(address()).toBe('/sign-in');
  });

  it('says so when signing out did not work', async () => {
    const user = await openApp('/account', { as: 'MECHANIC' });
    await user.click(await screen.findByRole('button', { name: 'Ieși din cont' }));
    loseConnection(await nextRequest('POST', LOGOUT));

    expect(textOf(await screen.findByRole('alert'))).toContain('Ești încă în cont.');
    expect(address()).toBe('/account');
  });

  describe('notifications of the app', () => {
    const on = signal(false);
    const refused = signal(false);
    const openSettings = vi.fn();

    function useApp(as: Role = 'MECHANIC') {
      on.set(false);
      refused.set(false);
      openSettings.mockClear();
      const notifications: AppNotifications = {
        news: signal(0),
        copyMayBeBehind: signal(false),
        on,
        refused,
        openSettings,
        turn: (wanted) => {
          on.set(wanted && !refused());
          return Promise.resolve(on());
        },
      };
      TestBed.overrideProvider(APP_NOTIFICATIONS, { useValue: notifications });
      return openApp('/account', { as });
    }

    const box = () =>
      screen.findByRole<HTMLInputElement>('checkbox', { name: /^Anunță-mă pe telefonul acesta/ });

    it('are switched on and off', async () => {
      const user = await useApp();
      expect((await box()).checked).toBe(false);

      await user.click(await box());
      expect(on()).toBe(true);
      await user.click(await box());
      expect(on()).toBe(false);
      expect((await box()).checked).toBe(false);
    });

    it('stay off if the system refuses, which the page says with a way out', async () => {
      const user = await useApp();
      refused.set(true);
      await user.click(await box());
      await waitFor(async () => {
        expect((await box()).checked).toBe(false);
      });

      expect(screen.getByText(/nu lasă aplicația să arate notificări/)).toBeTruthy();
      await user.click(screen.getByRole('button', { name: 'Deschide setările telefonului' }));
      expect(openSettings).toHaveBeenCalledTimes(1);
    });

    it('are nothing for someone who is never given a job', async () => {
      await useApp('READ_ONLY');
      await screen.findByRole('heading', { name: 'Cont' });

      expect(screen.queryByRole('checkbox')).toBeNull();
    });
  });

  describe('on a phone with the app', () => {
    const on = signal(false);
    const possible = signal(true);

    function useApp(hidesScreen: boolean, turn = (wanted: boolean) => Promise.resolve(wanted)) {
      on.set(false);
      possible.set(true);
      const lock: AppLock = {
        on,
        possible,
        hidesScreen,
        turn: async (wanted) => {
          on.set(await turn(wanted));
          return on();
        },
      };
      TestBed.overrideProvider(APP_LOCK, { useValue: lock });
      return openApp('/account', { as: 'MECHANIC' });
    }

    function box(): Promise<HTMLInputElement> {
      return screen.findByRole('checkbox', { name: /^Cere amprenta, fața sau codul telefonului/ });
    }

    it('locks the app with a finger, and says what that means for screenshots', async () => {
      const user = await useApp(true);
      expect((await box()).checked).toBe(false);
      expect(screen.getByText(/nu poți face capturi de ecran/)).toBeTruthy();

      await user.click(await box());

      expect(on()).toBe(true);
      expect((await box()).checked).toBe(true);
    });

    it('leaves the switch as it was when the finger was not recognised', async () => {
      const user = await useApp(false, () => Promise.resolve(false));
      expect(screen.queryByText(/capturi de ecran/)).toBeNull();

      await user.click(await box());

      await waitFor(async () => {
        expect((await box()).checked).toBe(false);
      });
    });

    it('says what is missing on a phone without a code', async () => {
      await useApp(true);
      await box();
      possible.set(false);

      expect(await screen.findByText(/pune întâi un cod de blocare pe telefon/)).toBeTruthy();
      expect(screen.queryByRole('checkbox')).toBeNull();
    });
  });

  it('has nothing to lock in a browser', async () => {
    await openApp('/account', { as: 'MECHANIC' });

    await screen.findByRole('radio', { name: 'Întunecat' });
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByText(/blo[ck]/)).toBeNull();
  });
});

describe('NameForm', () => {
  async function openForm() {
    const user = await openApp('/account/name', { as: 'READ_ONLY' });
    // Somebody else may have changed it since the session began.
    (await nextRequest('GET', ME)).flush({ ...currentUser('READ_ONLY'), version: 7 });
    return { user, name: await screen.findByLabelText<HTMLInputElement>('Numele tău') };
  }

  it('changes the name and shows it in the menu', async () => {
    const { user, name } = await openForm();
    await user.type(name, '-Pop');
    await user.click(screen.getByRole('button', { name: 'Salvează numele' }));

    const update = await nextRequest('PUT', ME);
    expect(bodyOf(update)).toEqual({ fullName: 'Ioana Șerban-Pop', version: 7 });
    const renamed = { ...currentUser('READ_ONLY'), fullName: 'Ioana Șerban-Pop', version: 8 };
    update.flush(renamed);
    (await nextRequest('GET', ME)).flush(renamed);

    expect(await screen.findByRole('link', { name: /Ioana Șerban-Pop/ })).toBeTruthy();
    await waitFor(() => {
      expect(address()).toBe('/account');
    });
  });

  it('keeps what was typed when an owner saved first', async () => {
    const { user, name } = await openForm();
    await user.type(name, '-Pop');
    await user.click(screen.getByRole('button', { name: 'Salvează numele' }));
    refuse(await nextRequest('PUT', ME), 409, 'STALE_VERSION');

    expect(textOf(await screen.findByRole('alert'))).toContain('Altcineva a salvat modificări');
    expect(name.value).toBe('Ioana Șerban-Pop');
  });
});

describe('EmailForm', () => {
  async function askFor(email: string) {
    const user = await openApp('/account/email', { as: 'MECHANIC' });
    await user.type(await screen.findByLabelText('Emailul nou'), email);
    await user.type(screen.getByLabelText('Parola actuală'), 'parola de acum');
    await user.click(screen.getByRole('button', { name: 'Trimite linkul' }));
    return user;
  }

  it('sends a link to the new address and says which one works until then', async () => {
    const user = await askFor('ioana@acasa.test');
    const change = await nextRequest('POST', EMAIL);
    expect(bodyOf(change)).toEqual({
      newEmail: 'ioana@acasa.test',
      currentPassword: 'parola de acum',
    });
    change.flush(null, { status: 202, statusText: 'Accepted' });

    await screen.findByRole('heading', { level: 1, name: 'Uită-te în email' });
    expect(screen.getByText(/^Am trimis un email la ioana@acasa\.test\./)).toBeTruthy();
    expect(
      screen.getByText('Până atunci intri în cont tot cu ioana@atelier-nord.test.'),
    ).toBeTruthy();
    // Nothing is left to be saved, so nobody is asked about it.
    await user.click(screen.getByRole('link', { name: 'Înapoi la Cont' }));
    await screen.findByRole('heading', { level: 1, name: 'Cont' });
  });

  it('points at a wrong password and keeps the address', async () => {
    await askFor('ioana@acasa.test');
    refuse(await nextRequest('POST', EMAIL), 400, 'VALIDATION_FAILED', {
      fields: { currentPassword: 'INCORRECT_PASSWORD' },
    });

    expect(await screen.findByText('Parola actuală nu este corectă.')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Emailul nou').value).toBe('ioana@acasa.test');
  });

  it('says how long to wait after too many requests, and keeps what was typed', async () => {
    await askFor('ioana@acasa.test');
    refuse(await nextRequest('POST', EMAIL), 429, 'RATE_LIMITED', {
      headers: { 'Retry-After': '1800' },
    });

    expect(textOf(await screen.findByRole('alert'))).toBe(
      'Prea multe cereri într-un timp scurt. Încearcă din nou peste 30 de minute.',
    );
    expect(screen.getByLabelText<HTMLInputElement>('Emailul nou').value).toBe('ioana@acasa.test');
  });
});

describe('PasswordForm', () => {
  async function fillIn(next = 'patru cuvinte la intamplare') {
    const user = await openApp('/account/password', { as: 'READ_ONLY' });
    await user.type(await screen.findByLabelText('Parola actuală'), 'parola de acum');
    await user.type(screen.getByLabelText('Parola nouă'), next);
    await user.click(screen.getByRole('button', { name: 'Schimbă parola' }));
    return user;
  }

  it('changes the password and says what happens on other devices', async () => {
    await fillIn();

    const change = await nextRequest('PUT', PASSWORD);
    expect(bodyOf(change)).toEqual({
      currentPassword: 'parola de acum',
      newPassword: 'patru cuvinte la intamplare',
    });
    change.flush(null, { status: 204, statusText: 'Changed' });

    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toContain('Parola este schimbată.');
    });
    expect(address()).toBe('/account');
  });

  it('points at a wrong current password', async () => {
    await fillIn();
    refuse(await nextRequest('PUT', PASSWORD), 400, 'VALIDATION_FAILED', {
      fields: { currentPassword: 'INCORRECT_PASSWORD' },
    });

    expect(await screen.findByText('Parola actuală nu este corectă.')).toBeTruthy();
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('Parola actuală'));
    });
  });

  it('refuses a new password that is known to thieves', async () => {
    await fillIn();
    refuse(await nextRequest('PUT', PASSWORD), 400, 'VALIDATION_FAILED', {
      fields: { newPassword: 'BREACHED_PASSWORD' },
    });

    expect(await screen.findByText(/apare în liste de parole furate/)).toBeTruthy();
  });

  it('says how long to wait after too many attempts', async () => {
    await fillIn();
    refuse(await nextRequest('PUT', PASSWORD), 429, 'TOO_MANY_ATTEMPTS', {
      headers: { 'Retry-After': '840' },
    });

    expect(textOf(await screen.findByRole('alert'))).toContain('14 minute');
  });

  it('asks for a password that is long enough before it sends anything', async () => {
    await fillIn('scurta');

    expect(await screen.findByText('Folosește cel puțin 12 caractere.')).toBeTruthy();
  });
});
