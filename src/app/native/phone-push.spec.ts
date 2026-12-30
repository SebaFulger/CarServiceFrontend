import { TestBed } from '@angular/core/testing';
import { screen } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { eventually } from '../../testing/eventually';
import { bodyOf, currentUser, loseConnection, nextRequest, sessionOf } from '../../testing/api';
import { FakePhone } from '../../testing/fake-phone';
import { arriveAt, install, letIn, openPhoneApp } from '../../testing/open-phone-app';
import { pageOf } from '../../testing/records';
import { Role } from '../core/api/models';
import { APP_NOTIFICATIONS } from '../core/device/app-notifications';
import { Session } from '../core/session/session';

const DEVICE = '/api/v1/users/me/push-device';
const JOB = '/service-records/0193a000-0000-7000-8000-00000000000a';

const phone = new FakePhone('ios');

describe('notifications', () => {
  beforeEach(() => {
    phone.reset();
  });

  afterEach(() => {
    document.head.querySelector('meta[name="push"]')?.remove();
  });

  async function start(role: Role = 'MECHANIC', on = 'ios'): Promise<UserEvent> {
    document.head.insertAdjacentHTML('beforeend', `<meta name="push" content="${on}" />`);
    install(phone, 'refresh-1');
    phone.keep('lock.user-ioana', 'off');
    const user = await openPhoneApp();
    const { accessToken, expiresInSeconds, user: person } = sessionOf(currentUser(role));
    (await nextRequest('POST', '/api/v1/auth/mobile/refresh')).flush({
      accessToken,
      expiresInSeconds,
      refreshToken: 'refresh-2',
      user: person,
    });
    await arriveAt('/vehicles');
    return user;
  }

  async function openWork(user: UserEvent): Promise<void> {
    await user.click(await screen.findByRole('link', { name: 'Lucrări' }));
    (await nextRequest('GET', '/api/v1/service-records')).flush(pageOf([]));
  }

  const later = () => new Promise((done) => setTimeout(done, 50));

  const notifications = () => {
    const service = TestBed.inject(APP_NOTIFICATIONS);
    if (service === null) {
      throw new Error('This app was built without them');
    }
    return service;
  };
  const yes = () => screen.findByRole('button', { name: 'Da, anunță-mă' });
  const isOffered = () => screen.queryByRole('button', { name: 'Da, anunță-mă' }) !== null;
  /** What Apple or Google have heard of this phone. */
  const registrations = () => phone.called('register').length;

  it('are offered when a mechanic opens the work for the first time', async () => {
    const user = await start();
    expect(phone.called('requestPermissions')).toEqual([]);
    await openWork(user);
    await user.click(await yes());

    const request = await nextRequest('PUT', DEVICE);
    expect(bodyOf(request)).toEqual({ platform: 'IOS', token: 'address-1' });
    expect(phone.kept('push.user-ioana')).toBe('on');
  });

  it('are not offered again after a no, and the system is not even asked', async () => {
    const user = await start();
    await openWork(user);
    await user.click(await screen.findByRole('button', { name: 'Nu acum' }));
    await user.click(await screen.findByRole('link', { name: 'Mașini' }));
    await arriveAt('/vehicles');
    await openWork(user);
    await later();

    expect(isOffered()).toBe(false);
    expect(phone.called('requestPermissions')).toEqual([]);
    expect(registrations()).toBe(0);
  });

  it('wait for our own question, also where the system allows them without asking', async () => {
    // Android 8 to 12.
    phone.notifications = 'granted';
    const user = await start();
    await later();
    expect(registrations()).toBe(0);
    expect(phone.called('letMessagesIn')).toEqual([]);
    expect(phone.called('unregister')).toEqual([]);

    await openWork(user);
    expect(registrations()).toBe(0);
    await user.click(await yes());
    await eventually(() => {
      expect(registrations()).toBe(1);
    });
  });

  async function startWithYes(): Promise<UserEvent> {
    phone.notifications = 'granted';
    phone.keep('push.user-ioana', 'on');
    return start();
  }

  it('are registered once at a start, although the phone knows the person before the server does', async () => {
    await startWithYes();
    const copy = { complete: true, vehicles: [], serviceRecords: [], jobTemplates: [] };
    (await nextRequest('GET', '/api/v1/offline-copy')).flush(copy, { headers: { ETag: '"one"' } });
    await eventually(() => {
      expect([...phone.files.keys()].join()).toContain('/person.');
    });
    const before = registrations();
    // The app is opened again.
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    await openPhoneApp();
    await arriveAt('/vehicles');
    await eventually(() => {
      expect(registrations()).toBe(before + 1);
    });
    await letIn();
    await later();

    expect(registrations()).toBe(before + 1);
  });

  it('are told to the server when there is a signal again', async () => {
    await startWithYes();
    loseConnection(await nextRequest('PUT', DEVICE));
    phone.tell('registration', { value: 'address-2' });

    expect(bodyOf(await nextRequest('PUT', DEVICE))).toMatchObject({ token: 'address-2' });
  });

  it.each(['OWNER', 'READ_ONLY'] as const)('are not offered to an %s', async (role) => {
    const user = await start(role);
    await openWork(user);
    await later();

    expect(isOffered()).toBe(false);
  });

  describe('in the account', () => {
    it('can be switched on after a no', async () => {
      phone.keep('push.user-ioana', 'off');
      await start();
      expect(notifications().on()).toBe(false);

      expect(await notifications().turn(true)).toBe(true);
      expect(notifications().on()).toBe(true);
      expect(bodyOf(await nextRequest('PUT', DEVICE))).toMatchObject({ token: 'address-1' });
    });

    it('can be switched off, here and on the server', async () => {
      await startWithYes();
      (await nextRequest('PUT', DEVICE)).flush(null);
      const off = notifications().turn(false);
      (await nextRequest('DELETE', DEVICE)).flush(null);

      expect(await off).toBe(false);
      expect(phone.called('letMessagesIn').at(-1)).toEqual({ on: false });
      expect(phone.called('unregister')).toHaveLength(1);
      expect(phone.called('removeAllDeliveredNotifications')).toHaveLength(1);
      expect(phone.kept('push.user-ioana')).toBe('off');
    });

    it('go quiet without a signal as well, and the server hears of it at the next start', async () => {
      await startWithYes();
      (await nextRequest('PUT', DEVICE)).flush(null);
      const off = notifications().turn(false);
      await eventually(() => {
        expect(phone.called('unregister')).toHaveLength(1);
      });
      loseConnection(await nextRequest('DELETE', DEVICE));
      expect(await off).toBe(false);
      expect(phone.kept('push.user-ioana')).toBe('ending');

      TestBed.resetTestingModule();
      document.body.replaceChildren();
      await openPhoneApp();
      await letIn();
      (await nextRequest('DELETE', DEVICE)).flush(null);
      await eventually(() => {
        expect(phone.kept('push.user-ioana')).toBe('off');
      });
      expect(registrations()).toBe(1);
    });

    it('say when the system refuses, and notice what was changed in its settings', async () => {
      phone.notifications = 'denied';
      phone.keep('push.user-ioana', 'off');
      await start();
      await eventually(() => {
        expect(notifications().refused()).toBe(true);
      });
      expect(await notifications().turn(true)).toBe(false);
      expect(registrations()).toBe(0);
      notifications().openSettings();
      phone.tell('pause');
      phone.notifications = 'granted';
      phone.tell('appStateChange', { isActive: true });

      await nextRequest('PUT', DEVICE);
      expect(phone.called('openNotificationSettings')).toHaveLength(1);
      expect(notifications().refused()).toBe(false);
      expect(notifications().on()).toBe(true);
    });

    it('know that older versions of Android hide them although they are allowed', async () => {
      phone.showsNotifications = false;
      await startWithYes();
      await eventually(() => {
        expect(notifications().refused()).toBe(true);
      });
      expect(notifications().on()).toBe(false);
    });
  });

  it('end on the phone when the person signs out, also without a signal', async () => {
    await startWithYes();
    (await nextRequest('PUT', DEVICE)).flush(null);
    const out = TestBed.inject(Session).signOut();
    loseConnection(await nextRequest('POST', '/api/v1/auth/mobile/logout'));
    await out;

    await eventually(() => {
      expect(phone.called('unregister')).toHaveLength(1);
      expect(phone.kept('receiving')).toBeUndefined();
    });
    expect(phone.called('letMessagesIn').at(-1)).toEqual({ on: false });
  });

  it('never touch the system in an app that was built without them', async () => {
    phone.notifications = 'granted';
    phone.keep('push.user-ioana', 'on');
    const user = await start('MECHANIC', '');
    expect(TestBed.inject(APP_NOTIFICATIONS)).toBeNull();
    await openWork(user);
    await later();

    expect(phone.called('register')).toEqual([]);
    expect(phone.called('checkPermissions')).toEqual([]);
  });

  it.each([
    [JOB, JOB],
    ['/admin', '/vehicles'],
    ['https://evil.test/service-records/x', '/vehicles'],
    [undefined, '/vehicles'],
  ])('lead from %s to %s', async (path, page) => {
    await start();
    phone.tell('pushNotificationActionPerformed', { notification: { data: { path } } });
    await later();

    await arriveAt(page);
  });
});
