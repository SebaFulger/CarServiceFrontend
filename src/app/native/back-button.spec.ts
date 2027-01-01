import { TestBed } from '@angular/core/testing';
import { screen, waitFor } from '@testing-library/dom';
import { currentUser, nextRequest, refuse } from '../../testing/api';
import { FakePhone } from '../../testing/fake-phone';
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

  it('does not lead the next person back to the pages of the one before', async () => {
    const user = await signedIn();
    phone.hasCode = false;
    void TestBed.inject(Session).signOut();
    (await nextRequest('POST', '/api/v1/auth/mobile/logout')).flush(null);
    await user.type(await screen.findByLabelText('Email'), 'dan@atelier-nord.test');
    await user.type(screen.getByLabelText('Parolă'), 'o parola lunga');
    await user.click(screen.getByRole('button', { name: 'Intră în cont' }));
    const dan = { ...currentUser('MECHANIC'), id: 'user-dan' };
    (await nextRequest('POST', '/api/v1/auth/mobile/login')).flush({
      ...phoneSession('refresh-dan'),
      user: dan,
    });
    await arriveAt('/today');
    press();
    await waitFor(() => {
      expect(left()).toBe(1);
    });
    await arriveAt('/today');

    // Their own pages are behind them as ever.
    await user.click(await screen.findByRole('link', { name: 'Cont' }));
    await arriveAt('/account');
    press();
    await arriveAt('/today');
    expect(left()).toBe(1);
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
