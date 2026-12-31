import { Location } from '@angular/common';
import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { bodyOf, loseConnection, nextRequest, refuse } from '../../../testing/api';
import { address, openApp, textOf } from '../../../testing/open-app';
import { MessageLink } from '../../core/api/models';

const LOOKUP = '/api/v1/messages/link/lookup';
const STOP = '/api/v1/messages/link/stop';
const SHOP: MessageLink = {
  shopName: 'Auto Popescu',
  shopPhone: '0744 123 456',
  language: 'RO',
  stopped: false,
};

describe('the page where a customer stops the messages', () => {
  async function openLink(
    options?: Parameters<typeof openApp>[1],
    shop: Partial<MessageLink> = {},
  ) {
    const user = await openApp('/m#token-1', options);
    const request = await nextRequest('POST', LOOKUP);
    expect(bodyOf(request)).toEqual({ token: 'token-1' });
    request.flush({ ...SHOP, ...shop });
    return { user, request };
  }

  const page = () => textOf(screen.getByRole('main'));
  const press = async (user: Awaited<ReturnType<typeof openApp>>) => {
    await user.click(await screen.findByRole('button', { name: 'Nu mai vreau mesaje' }));
  };

  it('asks one question, and changes nothing before the button is pressed', async () => {
    await openLink();

    expect(await screen.findByRole('heading', { name: 'Mesaje de la Auto Popescu' })).toBeTruthy();
    expect(page()).toBe(
      'Mesaje de la Auto PopescuVrei să nu mai primești mesaje de la acest service? Nu mai vreau mesaje',
    );
    TestBed.inject(HttpTestingController).verify();
  });

  it('stops all of them with one press, and says so', async () => {
    const { user } = await openLink();
    await press(user);
    expect(await screen.findByRole('button', { name: 'Se opresc…' })).toBeTruthy();
    const request = await nextRequest('POST', STOP);
    expect(bodyOf(request)).toEqual({ token: 'token-1' });
    request.flush(null);

    expect(
      await screen.findByText('Gata. Nu mai primești mesaje de la Auto Popescu.'),
    ).toBeTruthy();
    expect(textOf(screen.getByRole('status'))).toBe(
      'Gata. Nu mai primești mesaje de la Auto Popescu. Dacă te răzgândești, spune-le la 0744 123 456.',
    );
    expect(within(screen.getByRole('main')).queryByRole('button')).toBeNull();
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('heading'));
    });
  });

  it('says the same to someone who has done it before', async () => {
    await openLink({}, { stopped: true, shopPhone: undefined });

    expect(
      await screen.findByText('Gata. Nu mai primești mesaje de la Auto Popescu.'),
    ).toBeTruthy();
    expect(page()).toContain('Dacă te răzgândești, spune-i service-ului.');
    expect(within(screen.getByRole('main')).queryByRole('button')).toBeNull();
  });

  it('never claims that it has worked when nobody knows, and lets them press again', async () => {
    const { user } = await openLink();
    await press(user);
    loseConnection(await nextRequest('POST', STOP));

    expect(textOf(await screen.findByRole('alert'))).toBe(
      'Nu știm dacă a mers. Apasă din nou: nu strică nimic.',
    );
    expect(page()).not.toContain('Gata');
    await press(user);
    (await nextRequest('POST', STOP)).flush(null);
    expect(await screen.findByText(/^Gata\./)).toBeTruthy();
  });

  it('keeps the token out of the address, the title, the storage and every address it asks', async () => {
    const { user, request } = await openLink();
    await press(user);
    const stop = await nextRequest('POST', STOP);

    expect(TestBed.inject(Location).path(true)).toBe('/m');
    expect(document.title).toBe('Mesaje de la service · CarService');
    expect(JSON.stringify([localStorage, sessionStorage, history.state])).not.toContain('token-1');
    for (const { request: sent } of [request, stop]) {
      expect(sent.urlWithParams).not.toContain('token-1');
    }
    expect(document.documentElement.outerHTML).not.toContain('token-1');
    const robots = document.querySelector('meta[name=robots]');
    expect(robots?.getAttribute('content')).toBe('noindex, nofollow');
  });

  it('speaks the language of the shop, with the switch, and keeps the choice of this device', async () => {
    const { user } = await openLink({ language: 'ro' }, { language: 'EN' });

    expect(await screen.findByRole('button', { name: 'No more messages' })).toBeTruthy();
    expect(document.documentElement.lang).toBe('en');
    expect(localStorage.getItem('carservice.language')).toBe('ro');

    await user.click(screen.getByRole('radio', { name: 'Română' }));
    expect(await screen.findByRole('button', { name: 'Nu mai vreau mesaje' })).toBeTruthy();
  });

  it('is the same for someone who is signed in here, and leaves their session alone', async () => {
    const { user, request } = await openLink({ returning: true });
    await press(user);
    const stop = await nextRequest('POST', STOP);

    for (const { request: sent } of [request, stop]) {
      expect(sent.headers.has('Authorization')).toBe(false);
    }
    TestBed.inject(HttpTestingController).verify();
    expect(localStorage.getItem('carservice.session')).toBe('open');
    expect(address()).toBe('/m');
  });

  it('says what to do when the link does not work', async () => {
    await openApp('/m#token-1');
    refuse(await nextRequest('POST', LOOKUP), 404, 'LINK_NOT_VALID');

    expect(await screen.findByRole('heading', { name: 'Linkul nu mai este bun' })).toBeTruthy();
    expect(page()).toContain('sună la numărul din mesaj');
  });

  it('asks for the link when it was opened without its token', async () => {
    await openApp('/m');

    expect(await screen.findByRole('heading', { name: 'Deschide din nou linkul' })).toBeTruthy();
    TestBed.inject(HttpTestingController).expectNone(LOOKUP);
  });

  it('tries again after a lost connection, with the same link', async () => {
    const user = await openApp('/m#token-1');
    loseConnection(await nextRequest('POST', LOOKUP));

    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    expect(bodyOf(await nextRequest('POST', LOOKUP))).toEqual({ token: 'token-1' });
  });
});
