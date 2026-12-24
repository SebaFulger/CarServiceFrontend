import { TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { screen, waitFor, within } from '@testing-library/dom';
import { currentUser, loseConnection, nextRequest, refuse } from '../../../testing/api';
import { address, openApp } from '../../../testing/open-app';
import { RECORD, SHOP, VEHICLE, VLAD } from '../../../testing/records';

const ME = '/api/v1/users/me';
const VEHICLE_URL = '/api/v1/vehicles/vehicle-logan';
const RECORD_URL = '/api/v1/service-records/record-oil';
const COLLEAGUE_URL = '/api/v1/users/user-vlad';
const SHOP_URL = '/api/v1/shop';

const FORMS = [
  { page: '/vehicles/vehicle-logan/edit', url: VEHICLE_URL, data: VEHICLE, field: 'Model' },
  {
    page: '/service-records/record-oil/edit',
    url: RECORD_URL,
    data: RECORD,
    field: 'Ce s-a lucrat',
  },
  { page: '/team/user-vlad', url: COLLEAGUE_URL, data: VLAD, field: 'Nume' },
  { page: '/shop/edit', url: SHOP_URL, data: SHOP, field: 'Numele service-ului' },
];

describe('Attempt', () => {
  async function expectToStayOnAccount(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    expect(TestBed.inject(Router).currentNavigation()).toBeNull();
    expect(address()).toBe('/account');
  }

  /** Sends a form, and leaves its page before the answer has come. */
  async function leaveWhileSaving(form: (typeof FORMS)[number]): Promise<TestRequest> {
    const user = await openApp(form.page, { as: 'OWNER' });
    (await nextRequest('GET', form.url)).flush(form.data);
    await user.type(await screen.findByLabelText(form.field), ' II');
    await user.click(screen.getByRole('button', { name: /^Salvează/ }));
    const save = await nextRequest('PUT', form.url);

    await user.click(screen.getByRole('link', { name: /^Cont/ }));
    await user.click(await screen.findByRole('button', { name: 'Pleacă fără salvare' }));
    await screen.findByRole('heading', { level: 1, name: 'Cont' });
    return save;
  }

  it.each(FORMS)('leaves someone alone who has left $page before it was saved', async (form) => {
    const save = await leaveWhileSaving(form);
    save.flush(form.data);
    if (form.url === SHOP_URL) {
      (await nextRequest('GET', ME)).flush(currentUser());
    }

    await expectToStayOnAccount();
  });

  it('says nothing about a save that is refused after someone has left the form', async () => {
    refuse(await leaveWhileSaving(FORMS[0]), 409, 'STALE_VERSION');

    // It would say that the text is still here.
    await new Promise((shown) => setTimeout(shown, 300));
    expect(document.querySelector('ion-toast')?.message).toBeUndefined();
    expect(address()).toBe('/account');
  });

  it('leaves someone alone who has left before their password was changed', async () => {
    const user = await openApp('/account/password', { as: 'MECHANIC' });
    await user.type(await screen.findByLabelText('Parola actuală'), 'corect cal baterie');
    await user.type(screen.getByLabelText('Parola nouă'), 'capsator baterie corect');
    await user.click(screen.getByRole('button', { name: 'Schimbă parola' }));
    const change = await nextRequest('PUT', `${ME}/password`);

    await user.click(screen.getByRole('link', { name: 'Mașini' }));
    await user.click(await screen.findByRole('button', { name: 'Pleacă fără salvare' }));
    await screen.findByRole('heading', { level: 1, name: 'Mașini' });
    change.flush(null);

    await waitFor(() => {
      expect(document.querySelector('ion-toast')).not.toBeNull();
    });
    expect(address()).toBe('/vehicles');
  });

  it('says that a deletion has failed to someone who has left the page', async () => {
    const user = await openApp('/service-records/record-oil', { as: 'OWNER' });
    (await nextRequest('GET', RECORD_URL)).flush(RECORD);
    await user.click(await screen.findByRole('button', { name: 'Șterge lucrarea' }));
    const question = await screen.findByRole('alertdialog');
    await user.click(within(question).getByRole('button', { name: 'Șterge lucrarea' }));
    const deletion = await nextRequest('DELETE', RECORD_URL);
    await user.click(screen.getByRole('link', { name: /^Cont/ }));
    await screen.findByRole('heading', { level: 1, name: 'Cont' });

    loseConnection(deletion);

    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toBe(
        'Nu ajungem la server. Verifică internetul și încearcă din nou.',
      );
    });
  });

  it.each([
    { page: '/vehicles/vehicle-logan', url: VEHICLE_URL, data: VEHICLE, button: 'Șterge mașina' },
    {
      page: '/service-records/record-oil',
      url: RECORD_URL,
      data: RECORD,
      button: 'Șterge lucrarea',
    },
    { page: '/team/user-vlad', url: COLLEAGUE_URL, data: VLAD, button: 'Scoate din echipă' },
  ])('leaves someone alone who has left $page before it was deleted', async (sheet) => {
    const user = await openApp(sheet.page, { as: 'OWNER' });
    (await nextRequest('GET', sheet.url)).flush(sheet.data);
    await user.click(await screen.findByRole('button', { name: sheet.button }));
    const question = await screen.findByRole('alertdialog');
    await user.click(within(question).getByRole('button', { name: sheet.button }));
    const deletion = await nextRequest('DELETE', sheet.url);

    await user.click(screen.getByRole('link', { name: /^Cont/ }));
    await screen.findByRole('heading', { level: 1, name: 'Cont' });
    deletion.flush(null);

    await expectToStayOnAccount();
  });
});
