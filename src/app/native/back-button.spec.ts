import { TestBed } from '@angular/core/testing';
import { screen, waitFor } from '@testing-library/dom';
import { nextRequest, refuse } from '../../testing/api';
import { FakePhone } from '../../testing/fake-phone';
import { arriveAt, install, letIn, openPhoneApp } from '../../testing/open-phone-app';
import { pageOf } from '../../testing/records';
import { Overlays } from '../core/overlays/overlays';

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
    (await nextRequest('GET', '/api/v1/vehicles')).flush(pageOf([]));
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

    await arriveAt('/vehicles');
    expect(left()).toBe(0);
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
