import { screen, waitFor, within } from '@testing-library/dom';
import { bodyOf, currentUser, loseConnection, nextRequest, refuse } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp, textOf } from '../../../testing/open-app';
import { IOANA, TEAM, VLAD } from '../../../testing/records';
import { User } from '../../core/api/models';

const USERS = '/api/v1/users';
const ME = `${USERS}/me`;
const VLAD_URL = `${USERS}/user-vlad`;
const IOANA_URL = `${USERS}/user-ioana`;

describe('ColleagueForm', () => {
  function input(label: string | RegExp): HTMLInputElement {
    return screen.getByLabelText<HTMLInputElement>(label);
  }

  function role(name: RegExp): HTMLInputElement {
    return screen.getByRole<HTMLInputElement>('radio', { name });
  }

  async function openNew() {
    const user = await openApp('/team/new', { as: 'OWNER' });
    await screen.findByRole('heading', { name: 'Coleg nou' });
    return user;
  }

  async function openColleague(colleague: User) {
    const user = await openApp(`/team/${colleague.id}`, { as: 'OWNER' });
    (await nextRequest('GET', `${USERS}/${colleague.id}`)).flush(colleague);
    await screen.findByRole('heading', { name: colleague.fullName });
    return user;
  }

  async function findToast(message: string): Promise<void> {
    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toBe(message);
    });
  }

  function save(): HTMLElement {
    return screen.getByRole('button', { name: 'Salvează modificările' });
  }

  describe('for a new colleague', () => {
    it('adds them with a first password and says how they get it', async () => {
      const user = await openNew();
      expect(screen.getByText(/I-o spui tu/)).toBeTruthy();
      expect(role(/^Mecanic/).checked).toBe(true);
      expect(screen.queryByRole('checkbox')).toBeNull();

      await user.type(input('Nume'), ' Elena  Pop');
      await user.type(input('Email'), 'elena@atelier-nord.test ');
      await user.type(input('Parola de început'), 'corect cal baterie');
      await user.click(role(/^Doar vizualizare/));
      await user.click(screen.getByRole('button', { name: 'Adaugă colegul' }));

      const create = await nextRequest('POST', USERS);
      expect(bodyOf(create)).toEqual({
        fullName: 'Elena Pop',
        email: 'elena@atelier-nord.test',
        password: 'corect cal baterie',
        role: 'READ_ONLY',
      });
      create.flush({ ...VLAD, id: 'user-elena', fullName: 'Elena Pop' });

      (await nextRequest('GET', USERS)).flush(TEAM);
      expect(address()).toBe('/team');
      await findToast('Elena Pop poate intra acum în cont.');
    });

    it('explains a short password and an email that is taken, next to their fields', async () => {
      const user = await openNew();
      await user.type(input('Nume'), 'Elena Pop');
      await user.type(input('Email'), 'vlad@atelier-nord.test');
      await user.type(input('Parola de început'), 'scurta');
      await user.click(screen.getByRole('button', { name: 'Adaugă colegul' }));
      expect(await screen.findByText('Folosește cel puțin 12 caractere.')).toBeTruthy();

      await user.type(input('Parola de început'), ' dar mai lunga');
      await user.click(screen.getByRole('button', { name: 'Adaugă colegul' }));
      refuse(await nextRequest('POST', USERS), 409, 'EMAIL_TAKEN', { fields: { email: 'TAKEN' } });

      expect(await screen.findByText('Există deja un cont cu acest email.')).toBeTruthy();
      await waitFor(() => {
        expect(document.activeElement).toBe(input('Email'));
      });
      expect(input('Parola de început').value).toBe('scurta dar mai lunga');
    });

    it('says what a second attempt will show if the first one has worked', async () => {
      const user = await openNew();
      await user.type(input('Nume'), 'Elena Pop');
      await user.type(input('Email'), 'elena@atelier-nord.test');
      await user.type(input('Parola de început'), 'corect cal baterie');
      await user.click(screen.getByRole('button', { name: 'Adaugă colegul' }));

      loseConnection(await nextRequest('POST', USERS));

      expect(textOf(await screen.findByRole('alert'))).toContain(
        'Dacă vezi că există deja un cont cu acest email, caută colegul în echipă',
      );
    });
  });

  describe('for someone in the team', () => {
    it('changes the name, the role and the access, but never the email or password', async () => {
      const user = await openColleague(VLAD);
      expect(screen.getByText('vlad@atelier-nord.test')).toBeTruthy();
      expect(screen.queryByLabelText('Email')).toBeNull();
      expect(screen.queryByLabelText('Parola de început')).toBeNull();

      await user.clear(input('Nume'));
      await user.type(input('Nume'), 'Vlad Stănescu-Pop');
      await user.click(role(/^Proprietar/));
      await user.click(screen.getByRole('checkbox', { name: /^Cont activ/ }));
      await user.click(save());

      const update = await nextRequest('PUT', VLAD_URL);
      expect(bodyOf(update)).toEqual({
        fullName: 'Vlad Stănescu-Pop',
        role: 'OWNER',
        active: false,
        version: 2,
      });
      update.flush(VLAD);

      (await nextRequest('GET', USERS)).flush(TEAM);
      expect(address()).toBe('/team');
      await findToast('Modificările au fost salvate.');
    });

    it('keeps what was typed when another owner saved first', async () => {
      const user = await openColleague(VLAD);
      await user.type(input('Nume'), ' Jr.');
      await user.click(save());
      refuse(await nextRequest('PUT', VLAD_URL), 409, 'STALE_VERSION');

      expect(textOf(await screen.findByRole('alert'))).toContain('Altcineva a salvat modificări');
      expect(input('Nume').value).toBe('Vlad Stănescu Jr.');
      await user.click(screen.getByRole('button', { name: 'Încarcă varianta salvată' }));
      (await nextRequest('GET', VLAD_URL)).flush({ ...VLAD, role: 'READ_ONLY', version: 3 });

      await waitFor(() => {
        expect(role(/^Doar vizualizare/).checked).toBe(true);
      });
      expect(input('Nume').value).toBe('Vlad Stănescu');
      await user.click(save());
      expect(bodyOf(await nextRequest('PUT', VLAD_URL))).toMatchObject({ version: 3 });
    });

    it('removes them only after a confirmation', async () => {
      const user = await openColleague(VLAD);
      const remove = screen.getByRole('button', { name: 'Scoate din echipă' });

      await user.click(remove);
      const question = await screen.findByRole('alertdialog', {
        name: 'Scoți din echipă: Vlad Stănescu?',
      });
      expect(textOf(question)).toContain('Numele rămâne pe lucrările făcute.');
      await user.click(within(question).getByRole('button', { name: 'Renunță' }));
      await waitFor(() => {
        expect(screen.queryByRole('alertdialog')).toBeNull();
      });

      await user.click(remove);
      await user.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Scoate din echipă',
        }),
      );
      (await nextRequest('DELETE', VLAD_URL)).flush(null, { status: 204, statusText: 'Gone' });

      (await nextRequest('GET', USERS)).flush(TEAM);
      expect(address()).toBe('/team');
      await findToast('Vlad Stănescu nu mai este în echipă.');
    });

    it('stays on the page and says why someone could not be removed', async () => {
      const user = await openColleague({ ...VLAD, role: 'OWNER' });
      await user.click(screen.getByRole('button', { name: 'Scoate din echipă' }));
      await user.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Scoate din echipă',
        }),
      );
      refuse(await nextRequest('DELETE', VLAD_URL), 409, 'LAST_OWNER');

      expect(textOf(await screen.findByRole('alert'))).toContain('cel puțin un proprietar activ');
      expect(address()).toBe('/team/user-vlad');
    });

    it('offers the removal in a menu on a phone', async () => {
      usePhone();
      const user = await openColleague(VLAD);
      await user.click(screen.getByRole('button', { name: 'Mai multe acțiuni' }));

      const menu = await screen.findByRole('dialog', { name: 'Vlad Stănescu' });
      expect(within(menu).queryByRole('button', { name: /Modifică/ })).toBeNull();
      await user.click(within(menu).getByRole('button', { name: 'Scoate din echipă' }));

      expect(await screen.findByRole('alertdialog')).toBeTruthy();
    });

    it('says that a colleague is gone', async () => {
      await openApp('/team/user-vlad', { as: 'OWNER' });
      refuse(await nextRequest('GET', VLAD_URL), 404, 'USER_NOT_FOUND');

      expect(textOf(await screen.findByRole('alert'))).toContain('Colegul nu mai este în echipă.');
    });
  });

  describe('for the owner themselves', () => {
    it('explains why they cannot lock themselves out', async () => {
      await openColleague(IOANA);

      expect(screen.getByText(/Acesta este contul tău/)).toBeTruthy();
      expect(screen.queryByRole('checkbox')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Scoate din echipă' })).toBeNull();
    });

    it('refuses to leave the shop without an owner, and says what to do', async () => {
      const user = await openColleague(IOANA);
      await user.click(role(/^Mecanic/));
      await user.click(save());

      refuse(await nextRequest('PUT', IOANA_URL), 409, 'LAST_OWNER');

      expect(textOf(await screen.findByRole('alert'))).toBe(
        'Service-ul trebuie să aibă cel puțin un proprietar activ. Fă întâi proprietar un alt coleg.',
      );
    });

    it('shows a new name at once, and leaves the team to those who still own the shop', async () => {
      const user = await openColleague(IOANA);
      await user.type(input('Nume'), '-Pop');
      await user.click(role(/^Mecanic/));
      await user.click(save());
      (await nextRequest('PUT', IOANA_URL)).flush(IOANA);

      (await nextRequest('GET', ME)).flush({
        ...currentUser('MECHANIC'),
        fullName: 'Ioana Șerban-Pop',
      });

      expect(await screen.findByRole('link', { name: /Ioana Șerban-Pop/ })).toBeTruthy();
      expect(screen.queryByRole('link', { name: 'Echipă' })).toBeNull();
      await waitFor(() => {
        expect(address()).toBe('/vehicles');
      });
    });
  });
});
