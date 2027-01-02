import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { currentUser, sessionOf } from '../../../testing/api';
import { fakeFetch, FetchCall } from '../../../testing/fake-fetch';
import { usePhone } from '../../../testing/media';
import { address, mistakeIn, openApp, textOf } from '../../../testing/open-app';
import { pageOf } from '../../../testing/records';
import { AdminShop, FeatureState } from '../../core/api/models';
import { AppRestart } from '../../core/layout/app-restart';
import { Session } from '../../core/session/session';

const API = '/api/v1/admin';
const TOKEN = 'opaque-admin-token';
const REASON = 'Trimite linkuri false clienților.';

const NORD: AdminShop = {
  id: 'shop-nord',
  name: 'Atelier Nord',
  state: 'ACTIVE',
  createdAt: '2026-03-02T08:00:00Z',
  lastSignInAt: '2026-12-29T07:00:00Z',
  users: 4,
  customers: 312,
  vehicles: 401,
  serviceRecords: 1240,
  storedBytes: 84_000_000,
  smsLast30Days: 1_250,
  messagesSentLast30Days: 2_310,
  messagesRefusedLast30Days: 41,
  customersStoppedLast30Days: 7,
  version: 5,
};
const SUD: AdminShop = {
  ...NORD,
  id: 'shop-sud',
  name: 'Service Sud',
  state: 'CLOSED',
  closedAt: '2026-12-10T08:00:00Z',
  lastSignInAt: undefined,
  version: 9,
};

/** Everything is on, and only uploads have been off before. */
const FEATURES: FeatureState[] = [
  { feature: 'REGISTRATION', enabled: true, changes: [] },
  { feature: 'CUSTOMER_MESSAGES', enabled: true, changes: [] },
  { feature: 'SMS', enabled: true, changes: [] },
  {
    feature: 'UPLOADS',
    enabled: true,
    changes: [
      {
        enabled: true,
        reason: 'Stocarea merge din nou.',
        changedAt: '2026-12-20T09:30:00Z',
        changedBy: 'admin@carservice.test',
      },
      { enabled: false, reason: 'Stocarea nu răspunde.', changedAt: '2026-12-20T08:00:00Z' },
    ],
  },
  { feature: 'PHONE_NOTIFICATIONS', enabled: true, changes: [] },
];
const WITHOUT_SMS = FEATURES.map((state): FeatureState =>
  state.feature === 'SMS'
    ? {
        ...state,
        enabled: false,
        changes: [
          {
            enabled: false,
            reason: 'Furnizorul trimite de două ori.',
            changedAt: '2026-12-22T07:05:00Z',
            changedBy: 'admin@carservice.test',
          },
        ],
      }
    : state,
);

describe('the admin area', () => {
  let network: ReturnType<typeof fakeFetch>;

  beforeEach(() => {
    network = fakeFetch();
  });

  function refuse(call: FetchCall, status: number, code: string, fieldErrors: object[] = []): void {
    call.answer(status, { status, code, message: '', fieldErrors, requestId: 'request-1' });
  }

  async function signIn(user: UserEvent): Promise<FetchCall> {
    await user.type(await screen.findByLabelText('Email'), ' admin@carservice.test ');
    await user.type(screen.getByLabelText('Parolă'), 'parola-de-admin{Enter}');
    return network.next('POST', `${API}/sessions`);
  }

  async function enter(user: UserEvent): Promise<void> {
    (await signIn(user)).answer(201, { token: TOKEN, expiresAt: '2026-12-30T11:00:00Z' });
  }

  async function openList(shops = [NORD, SUD], at = '/admin'): Promise<UserEvent> {
    const user = await openApp(at);
    await enter(user);
    (await network.next('GET', `${API}/shops`)).answer(200, pageOf(shops));
    return user;
  }

  async function openShop(shop: AdminShop): Promise<UserEvent> {
    const user = await openList();
    await user.click(await screen.findByRole('link', { name: shop.name }));
    (await network.next('GET', `${API}/shops/${shop.id}`)).answer(200, shop);
    await screen.findByRole('heading', { level: 1, name: shop.name });
    return user;
  }

  function calledAt(path: string): FetchCall {
    const call = network.all.find(({ url }) => url.pathname === path);
    if (call === undefined) {
      throw new Error(`Nobody has asked for ${path}`);
    }
    return call;
  }

  async function openFeature(feature: string, features = FEATURES): Promise<UserEvent> {
    const user = await openApp(`/admin/features/${feature}`);
    await enter(user);
    (await network.next('GET', `${API}/features`)).answer(200, features);
    return user;
  }

  it('lets nobody in without an account of its own', async () => {
    const user = await openApp('/admin');
    const call = await signIn(user);
    expect(call.body).toEqual({ email: 'admin@carservice.test', password: 'parola-de-admin' });
    refuse(call, 401, 'INVALID_CREDENTIALS');

    // Nobody registers here, so the text does not speak of it.
    expect(textOf(await screen.findByRole('alert'))).toBe('Emailul sau parola nu sunt corecte.');
    expect(screen.getByLabelText<HTMLInputElement>('Parolă').value).toBe('parola-de-admin');
    expect(network.all).toHaveLength(1);
  });

  it('shows names and numbers, and sends the token in the header only', async () => {
    await openList();

    const [, nord, sud] = await screen.findAllByRole('row');
    expect(within(nord).getAllByRole('cell').map(textOf)).toEqual([
      'Atelier Nord',
      'Activ',
      '2 mar. 2026',
      '29 dec. 2026',
      '4',
      '312',
      '401',
      '1.240',
      '84 MB',
    ]);
    expect(textOf(sud)).toContain('Închis');
    expect(textOf(sud)).toContain('Nu se știe');

    const [login] = network.all;
    const list = calledAt(`${API}/shops`);
    expect(login.headers.has('Authorization')).toBe(false);
    expect(list.headers.get('Authorization')).toBe(`Bearer ${TOKEN}`);
    expect(Object.fromEntries(list.url.searchParams)).toEqual({
      sort: 'CREATED_AT',
      direction: 'DESC',
      page: '0',
      size: '20',
    });
  });

  it('never meets the session of a shop in the same browser', async () => {
    const elsewhere = vi.fn();
    const channel = new BroadcastChannel('carservice.session');
    channel.addEventListener('message', elsewhere);
    localStorage.setItem('carservice.session', 'session-of-user-ioana');
    document.cookie = 'XSRF-TOKEN=csrf-1; path=/';
    // Only with "#" is the address there before the app starts, as it is in a browser.
    await openList([NORD, SUD], '/admin#');
    await screen.findByRole('link', { name: 'Atelier Nord' });

    // The shop is not signed in here, not signed out elsewhere, and not told anything.
    TestBed.inject(HttpTestingController).verify();
    expect(TestBed.inject(Session).status()).toBe('anonymous');
    expect(localStorage.getItem('carservice.session')).toBe('session-of-user-ioana');
    expect(elsewhere).not.toHaveBeenCalled();
    for (const { init, headers } of network.all) {
      expect(init.credentials).toBe('omit');
      expect(headers.has('X-XSRF-TOKEN')).toBe(false);
    }
    const kept = JSON.stringify([
      Object.entries(localStorage),
      Object.entries(sessionStorage),
      history.state,
    ]);
    expect(kept + document.cookie + address()).not.toContain(TOKEN);

    // Another tab gets a new token for the shop.
    channel.postMessage({
      type: 'renewed',
      session: sessionOf(currentUser(), 'token-of-shop'),
      expiresAt: Date.now() + 900_000,
    });
    expect(TestBed.inject(Session).accessToken).toBeUndefined();
  });

  it('starts the app again for someone who comes from the pages of a shop', async () => {
    await openApp('/account', { as: 'OWNER' });
    await screen.findByRole('heading', { level: 1, name: 'Cont' });
    const restart = vi.spyOn(TestBed.inject(AppRestart), 'at').mockImplementation(() => undefined);

    await TestBed.inject(Router).navigateByUrl('/admin');

    expect(restart).toHaveBeenCalledExactlyOnceWith('/admin');
    expect(screen.queryByText('Administrare CarService')).toBeNull();
    expect(network.all).toEqual([]);
  });

  it('forgets the token when the area is left', async () => {
    await openList();
    await screen.findByRole('link', { name: 'Atelier Nord' });
    await TestBed.inject(Router).navigateByUrl('/sign-in');

    const last = await network.next('DELETE', `${API}/sessions/current`);
    expect(last.headers.get('Authorization')).toBe(`Bearer ${TOKEN}`);
    await TestBed.inject(Router).navigateByUrl('/admin');
    expect(await screen.findByRole('heading', { name: 'Intră ca administrator' })).toBeTruthy();
  });

  it('signs out at once, whatever the server says', async () => {
    const user = await openList();
    await user.click(await screen.findByRole('button', { name: 'Ieși din cont' }));

    await screen.findByRole('heading', { name: 'Intră ca administrator' });
    expect(screen.queryByText('Atelier Nord')).toBeNull();
    expect(screen.queryByText(/ține o oră/)).toBeNull();
    (await network.next('DELETE', `${API}/sessions/current`)).lose();
  });

  it('closes by itself after an hour', async () => {
    const user = await openApp('/admin');
    const call = await signIn(user);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    call.answer(201, { token: TOKEN, expiresAt: '1999-01-01T00:00:00Z' });
    await vi.advanceTimersByTimeAsync(59 * 60_000);
    expect(screen.queryByText(/ține o oră/)).toBeNull();

    await vi.advanceTimersByTimeAsync(2 * 60_000);
    vi.useRealTimers();

    expect(await screen.findByText(/Sesiunea de administrator ține o oră/)).toBeTruthy();
  });

  it('searches and filters, with the state in the address and the search not', async () => {
    const user = await openList();
    await user.type(await screen.findByRole('searchbox'), 'nord{Enter}');
    const search = await network.next('GET', `${API}/shops`);
    expect(search.url.searchParams.get('q')).toBe('nord');
    search.answer(200, pageOf([NORD]));
    await user.click(screen.getByRole('radio', { name: 'Suspendate' }));

    const filtered = await network.next('GET', `${API}/shops`);
    expect(filtered.url.searchParams.get('state')).toBe('SUSPENDED');
    expect(address()).toBe('/admin?state=SUSPENDED');
    filtered.answer(200, pageOf([]));
    await user.click(await screen.findByRole('button', { name: 'Arată toate service-urile' }));
    const all = await network.next('GET', `${API}/shops`);
    expect(all.url.searchParams.has('q')).toBe(false);
    expect(all.url.searchParams.has('state')).toBe(false);
  });

  it('says when there is nothing yet, and offers to try again after a failure', async () => {
    const user = await openApp('/admin');
    await enter(user);
    (await network.next('GET', `${API}/shops`)).lose();
    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    (await network.next('GET', `${API}/shops`)).answer(200, pageOf([]));

    expect(await screen.findByRole('heading', { name: 'Niciun service încă' })).toBeTruthy();
  });

  it('shows the same shops as a list on a phone', async () => {
    usePhone();
    await openList();

    const link = await screen.findByRole('link', { name: /Atelier Nord/ });
    expect(textOf(link)).toBe('Atelier Nord 401 mașini, 1.240 de lucrări Activ');
  });

  /** The form about who may sign in. The other one is about messages. */
  const access = () =>
    screen.getByRole('group', { name: /^(Suspendă|Redeschide)/ }).closest('form') ?? document.body;
  const messages = () =>
    screen.getByRole('group', { name: /mesajele/ }).closest('form') ?? document.body;

  it('shows what a shop has sent, and stops its messages for a reason in words', async () => {
    const user = await openShop(NORD);
    const numbers = screen.getByRole('heading', {
      name: 'Mesaje către clienți, în ultimele 30 de zile',
    });
    expect(textOf(numbers.closest('section') ?? document.body)).toMatch(
      /Trimise2\.310 ?SMS, cum le socotește furnizorul1\.250 ?Adrese sau numere care nu merg41 ?Opriri cu linkul din mesaj7$/,
    );

    await user.type(within(access()).getByLabelText('Motivul'), 'Altceva.');
    await user.type(within(messages()).getByLabelText('Motivul'), REASON);
    await user.click(screen.getByRole('button', { name: 'Oprește mesajele' }));
    const call = await network.next('POST', `${API}/shops/shop-nord/messages/block`);
    expect(call.body).toEqual({ reason: REASON, version: 5 });
    call.answer(200, { ...NORD, messagesBlockedAt: '2027-01-02T08:00:00Z', version: 6 });

    (await network.next('GET', `${API}/shops`)).answer(
      200,
      pageOf([{ ...NORD, messagesBlockedAt: '2027-01-02T08:00:00Z', version: 6 }]),
    );
    expect(await screen.findByText('mesaje oprite')).toBeTruthy();
    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toBe(
        'Atelier Nord nu mai trimite mesaje.',
      );
    });
  });

  it('lets a shop write again, and looks how it is now after an answer got lost', async () => {
    const user = await openShop({ ...NORD, messagesBlockedAt: '2027-01-02T08:00:00Z' });
    expect(textOf(document.body)).toContain('Oprite pe2 ian. 2027');
    await user.type(within(messages()).getByLabelText('Motivul'), 'Au dovedit acordurile.');
    await user.click(screen.getByRole('button', { name: 'Pornește mesajele din nou' }));
    const call = await network.next('POST', `${API}/shops/shop-nord/messages/allow`);
    expect(call.body).toEqual({ reason: 'Au dovedit acordurile.', version: 5 });
    call.lose();

    await user.click(
      await within(messages()).findByRole('button', { name: 'Vezi starea de acum' }),
    );
    (await network.next('GET', `${API}/shops/shop-nord`)).answer(200, { ...NORD, version: 6 });
    expect(await screen.findByRole('button', { name: 'Oprește mesajele' })).toBeTruthy();
    expect(screen.queryByText(/^Oprite pe/)).toBeNull();
  });

  it('suspends a shop for a reason in words', async () => {
    const user = await openShop(NORD);
    const button = screen.getByRole('button', { name: 'Suspendă accesul' });
    await user.click(button);
    const reason = within(access()).getByLabelText('Motivul');
    await waitFor(() => {
      expect(mistakeIn(reason)).toBe('Completează acest câmp.');
    });
    await user.type(reason, REASON);
    await user.click(button);

    const call = await network.next('POST', `${API}/shops/shop-nord/suspend`);
    expect(call.body).toEqual({ reason: REASON, version: 5 });
    call.answer(200, { ...NORD, state: 'SUSPENDED', version: 6 });
    // The list is loaded again, so it has the new state.
    (await network.next('GET', `${API}/shops`)).answer(200, pageOf([NORD]));
    expect(address()).toBe('/admin');
    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toBe(
        'Accesul pentru Atelier Nord este suspendat.',
      );
    });
  });

  it('opens a closed shop again', async () => {
    const user = await openShop(SUD);
    expect(textOf(document.body)).toContain('Închis pe10 dec. 2026');
    await user.type(within(access()).getByLabelText('Motivul'), 'Au cerut-o pe email.');
    await user.click(screen.getByRole('button', { name: 'Redeschide contul închis' }));

    const call = await network.next('POST', `${API}/shops/shop-sud/reactivate`);
    expect(call.body).toEqual({ reason: 'Au cerut-o pe email.', version: 9 });
  });

  it('keeps the reason when the shop has changed meanwhile, and shows how it is now', async () => {
    const user = await openShop(NORD);
    await user.type(within(access()).getByLabelText('Motivul'), REASON);
    await user.click(screen.getByRole('button', { name: 'Suspendă accesul' }));
    refuse(await network.next('POST', `${API}/shops/shop-nord/suspend`), 409, 'STALE_VERSION');

    await user.click(await screen.findByRole('button', { name: 'Încarcă varianta salvată' }));
    const now = await network.next('GET', `${API}/shops/shop-nord`);
    now.answer(200, { ...NORD, name: 'Atelier Nord Est', version: 7 });
    expect(await screen.findByText('Datele sunt cele de acum. Stare: Activ.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Atelier Nord Est' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Suspendă accesul' }));
    const again = await network.next('POST', `${API}/shops/shop-nord/suspend`);
    expect(again.body).toEqual({ reason: REASON, version: 7 });
  });

  it('keeps the reason through the end of a session', async () => {
    const user = await openShop(NORD);
    await user.type(within(access()).getByLabelText('Motivul'), REASON);
    await user.click(screen.getByRole('button', { name: 'Suspendă accesul' }));
    refuse(await network.next('POST', `${API}/shops/shop-nord/suspend`), 401, 'UNAUTHENTICATED');

    await screen.findByText(/Sesiunea de administrator ține o oră/);
    await enter(user);
    (await network.next('GET', `${API}/shops/shop-nord`)).answer(200, NORD);
    const reason = await within(
      await screen.findByRole('group', { name: 'Suspendă accesul' }),
    ).findByLabelText<HTMLTextAreaElement>('Motivul');
    expect(reason.value).toBe(REASON);
  });

  it('looks how the shop is now after an answer got lost, and keeps the reason if that fails too', async () => {
    const user = await openShop(NORD);
    await user.type(within(access()).getByLabelText('Motivul'), REASON);
    await user.click(screen.getByRole('button', { name: 'Suspendă accesul' }));
    (await network.next('POST', `${API}/shops/shop-nord/suspend`)).lose();
    await screen.findByText(/Nu știm dacă s-a salvat/);

    const look = screen.getByRole('button', { name: 'Vezi starea de acum' });
    await user.click(look);
    (await network.next('GET', `${API}/shops/shop-nord`)).lose();
    await screen.findByText(/Nu ajungem la server/);
    expect(within(access()).getByLabelText<HTMLTextAreaElement>('Motivul').value).toBe(REASON);

    await user.click(look);
    const now = await network.next('GET', `${API}/shops/shop-nord`);
    now.answer(200, { ...NORD, state: 'SUSPENDED', version: 6 });
    expect(await screen.findByText('Datele sunt cele de acum. Stare: Suspendat.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Redeschide accesul' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('stays on the page of a shop that is loaded again', async () => {
    const user = await openApp('/admin/shops/shop-nord');
    await enter(user);
    (await network.next('GET', `${API}/shops/shop-nord`)).lose();
    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    (await network.next('GET', `${API}/shops/shop-nord`)).answer(200, NORD);

    await screen.findByRole('heading', { level: 1, name: 'Atelier Nord' });
    expect(textOf(document.body)).toContain('Clienți312');
    expect(address()).toBe('/admin/shops/shop-nord');
  });

  it('says that a shop is gone, with the way back to the list', async () => {
    const user = await openApp('/admin/shops/shop-nord');
    await enter(user);
    refuse(await network.next('GET', `${API}/shops/shop-nord`), 404, 'SHOP_NOT_FOUND');

    expect(textOf(await screen.findByRole('alert'))).toBe(
      'Service-ul nu mai există. Poate a fost șters definitiv între timp.',
    );
    expect(screen.queryByLabelText('Motivul')).toBeNull();
    expect(screen.getByRole('link', { name: /Service-uri/ }).getAttribute('href')).toBe('/admin');
  });

  describe('what is on or off for everybody', () => {
    it('comes first, with what is off, since when and why', async () => {
      await openList();
      (await network.next('GET', `${API}/features`)).answer(200, WITHOUT_SMS);

      const sms = await screen.findByRole('link', { name: /^SMS-uri/ });
      expect(textOf(sms)).toBe(
        'SMS-uri Oprit din 22 dec. 2026, 09:05 Furnizorul trimite de două ori.',
      );
      expect(textOf(screen.getByRole('link', { name: /^Service-uri noi/ }))).toMatch(
        /^Service-uri noi ?Pornit$/,
      );
      const first = screen.getAllByRole('heading', { level: 2 }).map(textOf);
      expect(first).toEqual(['Pornit sau oprit pentru toți', 'Service-uri']);
    });

    it('can be asked for again without the shops', async () => {
      const user = await openList();
      (await network.next('GET', `${API}/features`)).lose();
      await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
      (await network.next('GET', `${API}/features`)).answer(200, FEATURES);

      expect(await screen.findByRole('link', { name: /^SMS-uri/ })).toBeTruthy();
    });

    it('is switched off only for a reason', async () => {
      const user = await openFeature('SMS');
      const button = await screen.findByRole('button', { name: 'Oprește pentru toți' });
      expect(screen.getByText(/^Cine a acceptat și email primește email/)).toBeTruthy();
      await user.click(button);
      const reason = screen.getByLabelText('Motivul');
      await waitFor(() => {
        expect(mistakeIn(reason)).toBe('Completează acest câmp.');
      });
      await user.type(reason, 'Furnizorul trimite  de două ori.');
      await user.click(button);

      const call = await network.next('PUT', `${API}/features/SMS`);
      expect(call.headers.get('Authorization')).toBe(`Bearer ${TOKEN}`);
      expect(call.body).toEqual({ enabled: false, reason: 'Furnizorul trimite de două ori.' });
      call.answer(200, WITHOUT_SMS[2]);
      await waitFor(() => {
        expect(address()).toBe('/admin');
        expect(document.querySelector('ion-toast')?.message).toBe('SMS-uri: oprit pentru toți.');
      });
    });

    it('says before messages are switched off whom shops have to call, and what nobody hears later', async () => {
      await openFeature('CUSTOMER_MESSAGES');

      const meaning = textOf(await screen.findByText(/^Niciun service nu mai trimite/));
      expect(meaning).toContain('pe cei cu programare, în calendar');
      expect(meaning).toContain('mutate sau anulate cât timp e oprit nu se mai anunță');
    });

    it('is switched on again, and says who did what before', async () => {
      const user = await openFeature('SMS', WITHOUT_SMS);
      expect(textOf(await screen.findByRole('listitem'))).toMatch(
        /^Oprit 22 dec\. 2026, 09:05 Furnizorul trimite de două ori\. ?admin@carservice\.test$/,
      );
      await user.type(screen.getByLabelText('Motivul'), 'Merge din nou.');
      await user.click(screen.getByRole('button', { name: 'Pornește din nou' }));

      const call = await network.next('PUT', `${API}/features/SMS`);
      expect(call.body).toEqual({ enabled: true, reason: 'Merge din nou.' });
    });

    it('names an admin who is gone as that', async () => {
      await openFeature('UPLOADS');

      const [, first] = await screen.findAllByRole('listitem');
      expect(textOf(first)).toContain('un cont de administrator care nu mai există');
    });

    it('looks how it is now after an answer got lost, and keeps the reason', async () => {
      const user = await openFeature('SMS');
      await user.type(await screen.findByLabelText('Motivul'), REASON);
      await user.click(screen.getByRole('button', { name: 'Oprește pentru toți' }));
      (await network.next('PUT', `${API}/features/SMS`)).lose();

      await user.click(await screen.findByRole('button', { name: 'Vezi starea de acum' }));
      (await network.next('GET', `${API}/features`)).answer(200, WITHOUT_SMS);
      expect(await screen.findByText('Datele sunt cele de acum. Stare: Oprit.')).toBeTruthy();
      expect(screen.getByLabelText<HTMLTextAreaElement>('Motivul').value).toBe(REASON);
      expect(screen.getByRole('button', { name: 'Pornește din nou' })).toBeTruthy();
    });

    it('is not there under another name', async () => {
      await openFeature('NOTHING');

      expect(await screen.findByText('Nu am găsit ce ai căutat.')).toBeTruthy();
      expect(screen.queryByLabelText('Motivul')).toBeNull();
    });
  });
});
