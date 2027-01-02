import { TestBed } from '@angular/core/testing';
import { Router, Routes } from '@angular/router';
import { screen, waitFor } from '@testing-library/dom';
import { address, openApp } from '../testing/open-app';
import { routes } from './app.routes';
import { Role } from './core/api/models';

const EVERYONE: readonly Role[] = ['OWNER', 'MECHANIC', 'READ_ONLY'];
const EDITORS: readonly Role[] = ['OWNER', 'MECHANIC'];
const OWNERS: readonly Role[] = ['OWNER'];

/** Who may do what the page is for, from the table of roles in `docs/architecture.md`. */
const PAGES: Record<string, { readonly heading: string; readonly roles: readonly Role[] }> = {
  today: { heading: 'Luni, 11 ianuarie', roles: EVERYONE },
  search: { heading: 'Caută', roles: EVERYONE },
  vehicles: { heading: 'Mașini', roles: EVERYONE },
  'vehicles/new': { heading: 'Mașină nouă', roles: EDITORS },
  'vehicles/:id': { heading: 'Fișa mașinii', roles: EVERYONE },
  'vehicles/:id/edit': { heading: 'Modifică mașina', roles: EDITORS },
  'vehicles/:id/owner': { heading: 'Mașina are alt proprietar', roles: EDITORS },
  'vehicles/:id/maintenance/new': { heading: 'Adaugă ce urmează', roles: EDITORS },
  'vehicles/:id/maintenance/:jobTemplateId/interval': { heading: 'Alt interval', roles: EDITORS },
  'vehicles/:id/maintenance/:jobTemplateId/done': {
    heading: 'Făcut în altă parte',
    roles: EDITORS,
  },
  'vehicles/:vehicleId/service-records/new': { heading: 'Lucrare nouă', roles: EDITORS },
  customers: { heading: 'Clienți', roles: EVERYONE },
  'customers/new': { heading: 'Client nou', roles: EDITORS },
  'customers/:id': { heading: 'Fișa clientului', roles: EVERYONE },
  'customers/:id/edit': { heading: 'Modifică clientul', roles: EDITORS },
  'customers/:id/erase': { heading: 'Șterge definitiv clientul', roles: OWNERS },
  'service-records': { heading: 'Lucrări', roles: EVERYONE },
  'service-records/new': { heading: 'Lucrare nouă', roles: EDITORS },
  'service-records/:id': { heading: 'Lucrare', roles: EVERYONE },
  'service-records/:id/edit': { heading: 'Modifică lucrarea', roles: EDITORS },
  calendar: { heading: 'Calendar', roles: EVERYONE },
  'appointments/new': { heading: 'Programare nouă', roles: EDITORS },
  'appointments/:id': { heading: 'Programare', roles: EVERYONE },
  'appointments/:id/edit': { heading: 'Modifică programarea', roles: EDITORS },
  'time-off/new': { heading: 'Zile libere', roles: OWNERS },
  due: { heading: 'De sunat', roles: EVERYONE },
  reports: { heading: 'Rapoarte', roles: ['OWNER', 'READ_ONLY'] },
  'job-templates': { heading: 'Lucrări obișnuite', roles: OWNERS },
  'job-templates/new': { heading: 'Lucrare obișnuită nouă', roles: OWNERS },
  'job-templates/:id': { heading: 'Lucrare obișnuită', roles: OWNERS },
  team: { heading: 'Echipă', roles: OWNERS },
  'team/new': { heading: 'Invită un coleg', roles: OWNERS },
  'team/:id': { heading: 'Coleg', roles: OWNERS },
  shop: { heading: 'Date service', roles: EVERYONE },
  'shop/edit': { heading: 'Modifică datele service-ului', roles: OWNERS },
  'shop/settings': { heading: 'Program și mesaje', roles: OWNERS },
  'shop/close': { heading: 'Închide contul service-ului', roles: OWNERS },
  exports: { heading: 'Descarcă datele', roles: OWNERS },
  'audit-log': { heading: 'Jurnal', roles: OWNERS },
  account: { heading: 'Cont', roles: EVERYONE },
  'account/name': { heading: 'Schimbă numele', roles: EVERYONE },
  'account/email': { heading: 'Schimbă emailul', roles: EVERYONE },
  'account/password': { heading: 'Schimbă parola', roles: EVERYONE },
  'account/delete': { heading: 'Șterge contul', roles: EVERYONE },
  'no-access': { heading: 'Nu ai acces aici', roles: EVERYONE },
};
/** For people without an account. Everyone else is taken to their day. */
const PUBLIC_PAGES: Record<string, string> = {
  '': 'Tot istoricul mașinii, după numărul de înmatriculare',
  'sign-in': 'Intră în cont',
  register: 'Creează cont pentru service',
  'forgot-password': 'Ai uitat parola?',
};
const EMAIL = 'Deschide linkul din email';
/**
 * Behind the links in emails, for customers, and in the store of Google, and the legal texts. Open to everyone, whoever is
 * signed in. Here without a token.
 */
const LINK_PAGES: Record<string, string> = {
  'confirm-registration': EMAIL,
  'confirm-email': EMAIL,
  'reset-password': EMAIL,
  'accept-invitation': EMAIL,
  terms: 'Termeni de utilizare',
  privacy: 'Confidențialitate',
  'data-processing': 'Prelucrarea datelor',
  cookies: 'Cookie-uri',
  'delete-account': 'Cum îți ștergi contul CarService',
  s: 'Deschide din nou linkul',
  m: 'Deschide din nou linkul',
};
/** For platform admins. It has nothing to do with the shops, see `features/admin/`. */
const ADMIN_PAGE = 'admin';
/** Only where something can wait to be sent, see `features/outbox/`. */
const PHONE_PAGE = 'outbox';

function pathsOf(tree: Routes): string[] {
  return tree.flatMap(({ path = '', children }) => (children ? pathsOf(children) : [path]));
}

function addressOf(path: string): string {
  return `/${path.replace(/:\w+/g, '4f6c1f9e-0a4b-4c53-9d38-7f6f3c1f2a10')}`;
}

describe('routes', () => {
  beforeEach(() => {
    // One page is called after the day.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-11T08:00:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function goTo(path: string): Promise<void> {
    await TestBed.inject(Router).navigateByUrl(addressOf(path));
  }

  /** The heading names the page, and a screen reader starts to read there. */
  async function expectPage(heading: string): Promise<void> {
    await waitFor(() => {
      const [first, ...others] = screen.getAllByRole('heading', { level: 1 });
      expect(first.textContent.trim()).toBe(heading);
      expect(others).toEqual([]);
      expect(document.activeElement).toBe(first);
    });
  }

  it('are all covered here', () => {
    expect(pathsOf(routes).sort()).toEqual(
      [
        ...Object.keys(PAGES),
        ...Object.keys(PUBLIC_PAGES),
        ...Object.keys(LINK_PAGES),
        ADMIN_PAGE,
        PHONE_PAGE,
        '**',
      ].sort(),
    );
  });

  it.each(EVERYONE)('open for %s what the role allows, and start at the heading', async (role) => {
    await openApp('/account', { as: role });
    await screen.findByRole('heading', { level: 1, name: 'Cont' });

    for (const [path, { heading, roles }] of Object.entries(PAGES).reverse()) {
      await goTo(path);
      await expectPage(roles.includes(role) ? heading : 'Nu ai acces aici');
    }
    for (const path of Object.keys(PUBLIC_PAGES)) {
      await goTo(path);
      expect(address()).toBe('/today');
    }
    for (const [path, heading] of Object.entries(LINK_PAGES)) {
      await goTo(path);
      await expectPage(heading);
    }
  });

  it('send a visitor to sign in, and remember where they wanted to go', async () => {
    await openApp('/register');
    await screen.findByRole('heading', { level: 1 });

    for (const path of Object.keys(PAGES)) {
      await goTo(path);
      expect(address()).toBe(`/sign-in?returnUrl=${encodeURIComponent(addressOf(path))}`);
    }
    for (const [path, heading] of Object.entries(PUBLIC_PAGES)) {
      await goTo(path);
      await expectPage(heading);
    }
    for (const [path, heading] of Object.entries(LINK_PAGES)) {
      await goTo(path);
      await expectPage(heading);
    }
  });
});
