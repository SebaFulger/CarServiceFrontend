import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import {
  NavigationBehaviorOptions,
  NavigationCancel,
  NavigationEnd,
  Router,
} from '@angular/router';
import { screen, waitFor } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { currentUser, nextRequest, refuse } from '../../testing/api';
import { eventually } from '../../testing/eventually';
import { FakePhone } from '../../testing/fake-phone';
import { drawn } from '../../testing/open-app';
import { arriveAt, install, letIn, openPhoneApp, phoneSession } from '../../testing/open-phone-app';
import { Overlays } from '../core/overlays/overlays';
import { Session } from '../core/session/session';

const phone = new FakePhone('android');

describe('the back button of Android', () => {
  beforeEach(() => {
    phone.reset();
  });

  const press = (canGoBack = true) => {
    phone.tell('backButton', { canGoBack });
  };
  const left = () => phone.called('minimizeApp').length;
  const here = () => TestBed.inject(Location).path();

  /** Where each press leads, one after the other. */
  async function pressed(times: number): Promise<string[]> {
    const router = TestBed.inject(Router);
    const places: string[] = [];
    for (let i = 0; i < times; i++) {
      const before = left();
      let isOver = false;
      const events = router.events.subscribe((event) => {
        isOver ||= event instanceof NavigationEnd || event instanceof NavigationCancel;
      });
      press();
      await eventually(() => {
        expect(isOver || left() > before).toBe(true);
      });
      await idle();
      events.unsubscribe();
      places.push(left() > before ? 'outside' : here());
    }
    return places;
  }

  /** A guard may have sent the router somewhere else. */
  async function idle(): Promise<void> {
    await drawn();
    await eventually(() => {
      expect(TestBed.inject(Router).currentNavigation()).toBeNull();
    });
  }

  async function open(address: string, extras?: NavigationBehaviorOptions): Promise<void> {
    await TestBed.inject(Router).navigateByUrl(address, extras);
    await idle();
  }

  async function signedIn() {
    install(phone, 'refresh-1');
    phone.keep('lock.user-ioana', 'off');
    const user = await openPhoneApp();
    await letIn();
    await nextRequest('GET', '/api/v1/today');
    await user.click(await screen.findByRole('link', { name: 'Cont' }));
    await arriveAt('/account');
    return user;
  }

  it('closes an open question first, and the answer is no', async () => {
    await signedIn();
    const answer = TestBed.inject(Overlays).confirm({ title: 'Ștergi?', text: '', confirm: 'Da' });
    await screen.findByText('Ștergi?');
    press();

    expect(await answer).toBe(false);
    await arriveAt('/account');
    expect(left()).toBe(0);
  });

  it('then goes back a page', async () => {
    await signedIn();
    press();

    await arriveAt('/today');
    expect(left()).toBe(0);
  });

  /** Android opens the keyboard for a field that gets the focus, and the next "back" would only close that. */
  it('leaves the field alone after the question whether to leave', async () => {
    const user = await signedIn();
    await user.click(await screen.findByRole('link', { name: /Schimbă numele/ }));
    await arriveAt('/account/name');
    (await nextRequest('GET', '/api/v1/users/me')).flush(currentUser());
    await user.type(await screen.findByLabelText('Numele tău'), 'x');
    press();
    await screen.findByText('Pleci fără să salvezi?');
    press();
    await waitFor(() => {
      expect(screen.queryByText('Pleci fără să salvezi?')).toBeNull();
    });
    await arriveAt('/account/name');

    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Schimbă numele' }));
    press();
    await screen.findByText('Pleci fără să salvezi?');
  });

  it('closes suggestions before it goes back', async () => {
    await signedIn();
    const box = document.createElement('input');
    box.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
      }
    });
    document.body.append(box);
    box.focus();
    press();

    await arriveAt('/account');
  });

  it('leaves the app where nothing is behind', async () => {
    await signedIn();
    press(false);

    await waitFor(() => {
      expect(left()).toBe(1);
    });
  });

  it('leaves the app right after signing in, and not only at the second try', async () => {
    install(phone);
    // Nothing is asked about a lock.
    phone.hasCode = false;
    const user = await openPhoneApp();
    await user.click((await screen.findAllByRole('link', { name: 'Intră în cont' }))[0]);
    await user.type(await screen.findByLabelText('Email'), 'ioana@atelier-nord.test');
    await user.type(screen.getByLabelText('Parolă'), 'o parola lunga');
    await user.click(screen.getByRole('button', { name: 'Intră în cont' }));
    (await nextRequest('POST', '/api/v1/auth/mobile/login')).flush(phoneSession('refresh-1'));
    await arriveAt('/today');
    press();

    await waitFor(() => {
      expect(left()).toBe(1);
    });
    await arriveAt('/today');
  });

  describe('when somebody else has had the app open before', () => {
    const DAN = { ...currentUser('MECHANIC'), id: 'user-dan' };

    async function danSignsIn(user: UserEvent): Promise<void> {
      phone.hasCode = false;
      await user.type(await screen.findByLabelText('Email'), 'dan@atelier-nord.test');
      await user.type(screen.getByLabelText('Parolă'), 'o parola lunga');
      await user.click(screen.getByRole('button', { name: 'Intră în cont' }));
      (await nextRequest('POST', '/api/v1/auth/mobile/login')).flush({
        ...phoneSession('refresh-dan'),
        user: DAN,
      });
    }

    async function danAfterIoana(): Promise<void> {
      const user = await signedIn();
      void TestBed.inject(Session).signOut();
      (await nextRequest('POST', '/api/v1/auth/mobile/logout')).flush(null);
      await danSignsIn(user);
      await arriveAt('/today');
    }

    it('leads through the pages of this person, and then out of the app', async () => {
      await danAfterIoana();
      await open('/vehicles');
      await open('/vehicles?page=1');
      await open('/vehicles?page=2', { replaceUrl: true });
      await open('/customers');

      expect(await pressed(5)).toEqual([
        '/vehicles?page=2',
        '/vehicles',
        '/today',
        'outside',
        'outside',
      ]);
      await open('/customers');
      expect(await pressed(2)).toEqual(['/today', 'outside']);
    });

    it('does not count wrong where this person may not see the page that they are sent to', async () => {
      const user = await signedIn();
      await open('/team');
      TestBed.inject(Session).end();
      await danSignsIn(user);
      await screen.findByRole('heading', { name: 'Nu ai acces aici' });
      await open('/today');

      expect(await pressed(2)).toEqual(['/today', 'outside']);
    });

    it('does not count wrong where a page is not allowed any more', async () => {
      await danAfterIoana();
      await open('/vehicles/new');
      await open('/vehicles');
      void TestBed.inject(Session).reloadUser();
      const me = await nextRequest('GET', '/api/v1/users/me');
      me.flush({ ...DAN, role: 'READ_ONLY' });

      const places = await pressed(3);
      expect(places).not.toContain('/account');
      expect(places.at(-1)).toBe('outside');
    });

    it('is not led past their first page by two presses at once', async () => {
      await danAfterIoana();
      await open('/vehicles');
      press();
      press();

      await arriveAt('/today');
      // The second one would have led on by now.
      await new Promise((later) => setTimeout(later, 100));
      expect(here()).toBe('/today');
    });
  });

  it('asks each time again about what is not saved, and then leads on as before', async () => {
    const user = await signedIn();
    await open('/account/name');
    (await nextRequest('GET', '/api/v1/users/me')).flush(currentUser());
    await user.type(await screen.findByLabelText('Numele tău'), 'x');
    const question = 'Pleci fără să salvezi?';
    for (let times = 0; times < 3; times++) {
      press();
      await screen.findByText(question);
      press();
      await waitFor(() => {
        expect(screen.queryByText(question)).toBeNull();
      });
      await arriveAt('/account/name');
      await idle();
    }
    press();
    await user.click(await screen.findByRole('button', { name: 'Pleacă fără salvare' }));
    await arriveAt('/account');
    await idle();

    expect(await pressed(2)).toEqual(['/today', 'outside']);
  });

  it('is not dead for ever when the web view has not gone back', async () => {
    await signedIn();
    const time = vi.spyOn(performance, 'now').mockReturnValue(10_000);
    const goBack = vi.spyOn(TestBed.inject(Location), 'back').mockReturnValue(undefined);
    press();
    press();
    expect(goBack).toHaveBeenCalledTimes(1);

    time.mockReturnValue(11_000);
    press();
    expect(goBack).toHaveBeenCalledTimes(2);
  });

  it('does not lead someone who has left back to pages that turn them away', async () => {
    install(phone);
    await openPhoneApp();
    await screen.findByRole('heading', { level: 1 });
    press();

    await waitFor(() => {
      expect(left()).toBe(1);
    });
  });

  it('does not get past the lock', async () => {
    install(phone, 'refresh-1');
    phone.keep('lock.user-ioana', 'on');
    phone.finger = 'userCancel';
    await openPhoneApp();
    await letIn();
    press();

    await waitFor(() => {
      expect(left()).toBe(1);
    });
    expect(document.querySelector('dialog')?.open).toBe(true);
  });

  it('does not get past the word that the app is too old', async () => {
    install(phone, 'refresh-1');
    await openPhoneApp();
    const { Outdated } = await import('./outdated');
    refuse(await nextRequest('POST', '/api/v1/auth/mobile/refresh'), 426, 'CLIENT_TOO_OLD');
    // The interceptor that listens for it stands in the configuration of the build for the apps.
    TestBed.inject(Outdated).set();
    await screen.findByRole('heading', { name: 'Aplicația trebuie actualizată' });
    press();

    await waitFor(() => {
      expect(left()).toBe(1);
    });
    expect(document.querySelector('dialog')?.open).toBe(true);
  });
});
