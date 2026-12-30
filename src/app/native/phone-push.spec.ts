import { TestBed } from '@angular/core/testing';
import { screen } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, currentUser, loseConnection, nextRequest, sessionOf } from '../../testing/api';
import { FakePhone } from '../../testing/fake-phone';
import { arriveAt, install, letIn, openPhoneApp } from '../../testing/open-phone-app';
import { pageOf } from '../../testing/records';
import { Role } from '../core/api/models';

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

  it('are offered when a mechanic opens the work for the first time', async () => {
    const user = await start();
    expect(phone.called('requestPermissions')).toEqual([]);
    await openWork(user);
    await user.click(await screen.findByRole('button', { name: 'Da, anunță-mă' }));

    const request = await nextRequest('PUT', DEVICE);
    expect(bodyOf(request)).toEqual({ platform: 'IOS', token: 'address-1' });
    expect(phone.kept('push.user-ioana')).toBe('asked');
  });

  it('are not offered again after a no, and the system is not even asked', async () => {
    const user = await start();
    await openWork(user);
    await user.click(await screen.findByRole('button', { name: 'Nu acum' }));
    await user.click(await screen.findByRole('link', { name: 'Mașini' }));
    await arriveAt('/vehicles');
    await openWork(user);
    await later();

    expect(screen.queryByRole('button', { name: 'Da, anunță-mă' })).toBeNull();
    expect(phone.called('requestPermissions')).toEqual([]);
  });

  it('are registered once at a start, although the phone knows the person before the server does', async () => {
    phone.notifications = 'granted';
    await start();
    const copy = { complete: true, vehicles: [], serviceRecords: [], jobTemplates: [] };
    (await nextRequest('GET', '/api/v1/offline-copy')).flush(copy, { headers: { ETag: '"one"' } });
    await vi.waitFor(() => {
      expect([...phone.files.keys()].join()).toContain('/person.');
    });
    const before = phone.called('register').length;
    // The app is opened again.
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    await openPhoneApp();
    await arriveAt('/vehicles');
    await vi.waitFor(() => {
      expect(phone.called('register')).toHaveLength(before + 1);
    });
    await letIn();
    await later();

    expect(phone.called('register')).toHaveLength(before + 1);
  });

  it('are registered at every start once they are allowed, and again when the signal is back', async () => {
    phone.notifications = 'granted';
    await start();
    loseConnection(await nextRequest('PUT', DEVICE));
    const { PhoneCopy } = await import('./phone-copy');
    vi.spyOn(TestBed.inject(PhoneCopy), 'answer').mockResolvedValue(undefined);
    await later();
    phone.tell('registration', { value: 'address-2' });

    expect(bodyOf(await nextRequest('PUT', DEVICE))).toMatchObject({ token: 'address-2' });
  });

  it.each(['OWNER', 'READ_ONLY'] as const)('are nothing for an %s', async (role) => {
    const user = await start(role);
    await openWork(user);
    await later();

    expect(screen.queryByRole('button', { name: 'Da, anunță-mă' })).toBeNull();
  });

  it('never touch the system in an app that was built without them', async () => {
    phone.notifications = 'granted';
    const user = await start('MECHANIC', '');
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
