import { TestBed } from '@angular/core/testing';
import { screen, waitFor } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { nextRequest } from '../../testing/api';
import { FakePhone } from '../../testing/fake-phone';
import { arriveAt, install, letIn, openPhoneApp, phoneSession } from '../../testing/open-phone-app';
import { textOf } from '../../testing/open-app';
import { pageOf } from '../../testing/records';
import { Session } from '../core/session/session';

const LOCK = 'lock.user-ioana';
const MINUTE = 60_000;

const phone = new FakePhone('android');

describe('the lock of the app', () => {
  beforeEach(() => {
    phone.reset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const cover = () => document.querySelector('dialog');
  const isCovered = () => cover()?.open === true;
  const secret = () => phone.called('setSecret').at(-1)?.['secret'];

  async function lockedApp(): Promise<UserEvent> {
    install(phone, 'refresh-1');
    phone.keep(LOCK, 'on');
    const user = await openPhoneApp();
    await letIn();
    return user;
  }

  async function openOnce(): Promise<UserEvent> {
    const user = await lockedApp();
    await waitFor(() => {
      expect(isCovered()).toBe(false);
    });
    return user;
  }

  /** The app leaves the screen and comes back after some time. */
  function away(time: number): void {
    const now = Date.now();
    vi.spyOn(Date, 'now')
      .mockReturnValueOnce(now)
      .mockReturnValueOnce(now + time);
    phone.tell('appStateChange', { isActive: false });
    TestBed.tick();
    expect(isCovered()).toBe(true);
    phone.tell('appStateChange', { isActive: true });
    TestBed.tick();
  }

  it('is not there for someone who has not asked for it', async () => {
    install(phone, 'refresh-1');
    phone.keep(LOCK, 'off');
    await openPhoneApp();
    await letIn();
    await arriveAt('/vehicles');

    expect(isCovered()).toBe(false);
    expect(phone.called('internalAuthenticate')).toEqual([]);
    expect(phone.called('setSecret')).not.toContainEqual({ secret: true });
  });

  it('asks before the first page is drawn, with the code of the phone as the other way', async () => {
    phone.finger = 'userCancel';
    const user = await lockedApp();

    await screen.findByRole('heading', { name: 'Aplicația este blocată' });
    expect(isCovered()).toBe(true);
    expect(secret()).toBe(true);
    expect(phone.called('internalAuthenticate')[0]).toMatchObject({
      allowDeviceCredential: true,
      reason: 'Deblochează CarService',
    });
    // Whoever closes the question knows that they have.
    expect(screen.queryByRole('alert')).toBeNull();

    const unlock = screen.getByRole('button', { name: 'Deblochează' });
    await waitFor(() => {
      expect(unlock.ariaDisabled).toBeNull();
    });
    phone.finger = '';
    await user.click(unlock);
    await waitFor(() => {
      expect(isCovered()).toBe(false);
    });
  });

  it('lets iOS show other pages only while it is open, whoever swipes from the edge', async () => {
    const isOpen = () => phone.called('setOpen').at(-1)?.['open'];
    phone.finger = 'userCancel';
    const user = await lockedApp();
    const unlock = await screen.findByRole('button', { name: 'Deblochează' });
    expect(phone.called('setOpen')).not.toContainEqual({ open: true });

    await waitFor(() => {
      expect(unlock.ariaDisabled).toBeNull();
    });
    phone.finger = '';
    await user.click(unlock);
    await waitFor(() => {
      expect(isOpen()).toBe(true);
    });
    away(4 * MINUTE);
    await waitFor(() => {
      expect(phone.called('setOpen').slice(-2)).toEqual([{ open: false }, { open: true }]);
    });
    phone.finger = 'userCancel';
    away(5 * MINUTE);
    await waitFor(() => {
      expect(isOpen()).toBe(false);
    });
  });

  it('says that it is open after each rest to a window that closes by itself, also without a lock', async () => {
    install(phone, 'refresh-1');
    phone.keep(LOCK, 'off');
    await openPhoneApp();
    await letIn();
    expect(phone.called('setOpen')).toEqual([{ open: true }]);

    phone.tell('appStateChange', { isActive: false });
    phone.tell('appStateChange', { isActive: true });
    await waitFor(() => {
      expect(phone.called('setOpen')).toEqual([{ open: true }, { open: true }]);
    });
  });

  it('stays shut for anyone else', async () => {
    phone.finger = 'authenticationFailed';
    await lockedApp();

    expect(textOf(await screen.findByRole('alert'))).toMatch(/^Nu te-am recunoscut/);
    expect(isCovered()).toBe(true);
    // It waits for the button, and does not ask without end.
    expect(phone.called('internalAuthenticate')).toHaveLength(1);
  });

  it('asks again after five minutes away, and not before', async () => {
    await openOnce();
    phone.finger = 'userCancel';

    away(4 * MINUTE);
    expect(isCovered()).toBe(false);

    away(5 * MINUTE);
    expect(isCovered()).toBe(true);
    await screen.findByRole('heading', { name: 'Aplicația este blocată' });
  });

  it('asks when the clock was moved back meanwhile', async () => {
    await openOnce();
    phone.finger = 'userCancel';

    away(-60 * MINUTE);
    expect(isCovered()).toBe(true);
  });

  it('is there when the vault cannot say whether it was wanted', async () => {
    install(phone, 'refresh-1');
    phone.vault.set(`capacitor-storage_${LOCK}`, 'broken');
    phone.finger = 'userCancel';
    await openPhoneApp();
    await letIn();

    expect(isCovered()).toBe(true);
  });

  it('lets people use their password instead, and keeps their choice', async () => {
    phone.finger = 'biometryLockout';
    const user = await lockedApp();
    await user.click(await screen.findByRole('button', { name: 'Intră cu parola' }));

    (await nextRequest('POST', '/api/v1/auth/mobile/logout')).flush(null);
    await waitFor(() => {
      expect(isCovered()).toBe(false);
    });
    expect(TestBed.inject(Session).status()).toBe('anonymous');
    expect(phone.kept('session')).toBeUndefined();
    expect(phone.kept(LOCK)).toBe('on');
  });

  it('goes with the person who signs out', async () => {
    await openOnce();
    await arriveAt('/vehicles');
    await TestBed.inject(Session).signOut();
    (await nextRequest('POST', '/api/v1/auth/mobile/logout')).flush(null);

    await waitFor(() => {
      expect(secret()).toBe(false);
    });
    expect(phone.kept(LOCK)).toBeUndefined();
  });

  describe('is offered once after signing in', () => {
    async function signIn(): Promise<UserEvent> {
      const user = await openPhoneApp();
      await user.click((await screen.findAllByRole('link', { name: /^Intră/ }))[0]);
      await user.type(await screen.findByLabelText('Email'), 'ioana@atelier-nord.test');
      await user.type(screen.getByLabelText('Parolă'), 'o parola lunga{Enter}');
      (await nextRequest('POST', '/api/v1/auth/mobile/login')).flush(phoneSession('refresh-1'));
      (await nextRequest('GET', '/api/v1/vehicles')).flush(pageOf([]));
      return user;
    }

    it('and is on after a yes', async () => {
      install(phone);
      const user = await signIn();
      await user.click(await screen.findByRole('button', { name: 'Blochează aplicația' }));

      await waitFor(() => {
        expect(phone.kept(LOCK)).toBe('on');
      });
      expect(phone.called('internalAuthenticate')).toHaveLength(1);
      expect(secret()).toBe(true);
    });

    it('also when the phone answers only after the first page is there', async () => {
      install(phone);
      phone.slowness = 500;
      await signIn();
      await arriveAt('/vehicles');

      expect(await screen.findByRole('button', { name: 'Blochează aplicația' })).toBeTruthy();
    });

    it('and is off after a no, for good', async () => {
      install(phone);
      const user = await signIn();
      await user.click(await screen.findByRole('button', { name: 'Nu acum' }));

      await waitFor(() => {
        expect(phone.kept(LOCK)).toBe('off');
      });
    });

    it('but not on a phone that has no code of its own', async () => {
      install(phone);
      phone.hasCode = false;
      await signIn();
      await new Promise((later) => setTimeout(later, 50));

      expect(screen.queryByRole('button', { name: 'Blochează aplicația' })).toBeNull();
      expect(phone.kept(LOCK)).toBeUndefined();
    });
  });

  it('is a switch in the account, and asks for the finger there too', async () => {
    install(phone, 'refresh-1');
    phone.keep(LOCK, 'off');
    const user = await openPhoneApp();
    await letIn();
    await arriveAt('/vehicles');
    await user.click(await screen.findByRole('link', { name: 'Cont' }));
    const lock = await screen.findByRole<HTMLInputElement>('checkbox', { name: /^Cere amprenta/ });
    expect(lock.checked).toBe(false);

    phone.finger = 'userCancel';
    await user.click(lock);
    await waitFor(() => {
      expect(lock.checked).toBe(false);
    });
    expect(phone.kept(LOCK)).toBe('off');

    phone.finger = '';
    await user.click(lock);
    await waitFor(() => {
      expect(phone.kept(LOCK)).toBe('on');
    });
    expect(lock.checked).toBe(true);
  });
});
