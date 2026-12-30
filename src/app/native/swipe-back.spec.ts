import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { screen } from '@testing-library/dom';
import { nextRequest } from '../../testing/api';
import { FakePhone } from '../../testing/fake-phone';
import { address, drawn } from '../../testing/open-app';
import { arriveAt, install, letIn, openPhoneApp } from '../../testing/open-phone-app';
import { pageOf } from '../../testing/records';

const phone = new FakePhone('ios');

describe('a swipe from the edge of an iPhone', () => {
  beforeEach(() => {
    phone.reset();
  });

  const swipe = (canGoBack = true) => {
    phone.tell('back', { canGoBack });
  };

  async function inTheAccount() {
    install(phone, 'refresh-1');
    phone.keep('lock.user-ioana', 'off');
    const user = await openPhoneApp();
    await letIn();
    (await nextRequest('GET', '/api/v1/vehicles')).flush(pageOf([]));
    await user.click(await screen.findByRole('link', { name: 'Cont' }));
    await arriveAt('/account');
  }

  it('goes back a page, and stays in the app where nothing is behind', async () => {
    await inTheAccount();
    swipe(false);
    await drawn();
    expect(address()).toBe('/account');
    expect(phone.called('minimizeApp')).toEqual([]);

    swipe();
    await arriveAt('/vehicles');
  });

  it('does nothing behind the lock', async () => {
    install(phone, 'refresh-1');
    phone.keep('lock.user-ioana', 'on');
    phone.finger = 'userCancel';
    await openPhoneApp();
    await letIn();
    await screen.findByRole('button', { name: 'Deblochează' });
    const goBack = vi.spyOn(TestBed.inject(Location), 'back');
    swipe();

    expect(goBack).not.toHaveBeenCalled();
  });
});
