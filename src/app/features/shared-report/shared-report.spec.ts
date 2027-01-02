import { Location } from '@angular/common';
import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor } from '@testing-library/dom';
import {
  bodyOf,
  currentUser,
  loseConnection,
  nextRequest,
  queryOf,
  refuse,
  sessionOf,
} from '../../../testing/api';
import { errorFile, watchDownloads } from '../../../testing/downloads';
import { address, drawn, openApp, textOf } from '../../../testing/open-app';
import { REPORT } from '../../../testing/records';

const OPEN = '/api/v1/share/report';

describe('SharedReport', () => {
  async function openLink(options?: Parameters<typeof openApp>[1]) {
    const user = await openApp('/s#token-1', options);
    const request = await nextRequest('POST', OPEN);
    return { user, request };
  }

  it('shows a stranger the finished work, with the prices of the shop', async () => {
    const { request } = await openLink();
    expect(bodyOf(request)).toEqual({ token: 'token-1' });
    request.flush(REPORT);

    await screen.findByText('CJ 12 STF');
    const page = textOf(document.body);
    for (const text of [
      'Atelier Nord',
      'Dacia Logan MCV',
      'UU1KSD0A658123456',
      '18 dec. 2026',
      '142.380 km',
      'Schimb ulei și filtre',
      'Manoperă, 1,5 × 150,00 €',
      '225,00 €',
      'Garanție: 12 luni la piese',
      '640,00 €',
      'Linkul merge până pe 19 ian. 2027.',
    ]) {
      expect(page).toContain(text);
    }
    expect(screen.getAllByRole('heading').map(textOf)).toEqual([
      'Ce s-a lucrat la mașină',
      'Atelier Nord',
      '2026',
      '2025',
    ]);
    expect(screen.getByRole('link', { name: '0264 555 018' }).getAttribute('href')).toBe(
      'tel:0264555018',
    );
  });

  it('takes the token out of the address and keeps search engines away', async () => {
    const { request } = await openLink();

    expect(TestBed.inject(Location).path(true)).toBe('/s');
    expect(request.request.url).not.toContain('token-1');
    expect(JSON.stringify([localStorage, sessionStorage])).not.toContain('token-1');
    const robots = document.querySelector('meta[name=robots]');
    expect(robots?.getAttribute('content')).toBe('noindex, nofollow');
  });

  it('is the same for someone who is signed in here, and leaves their session alone', async () => {
    const { request } = await openLink({ returning: true });
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush(REPORT);
    await screen.findByText('CJ 12 STF');

    // Another tab signs in, which would lead away from here.
    new BroadcastChannel('carservice.session').postMessage({
      type: 'renewed',
      session: sessionOf(currentUser()),
      expiresAt: Date.now() + 900_000,
    });
    await drawn();

    TestBed.inject(HttpTestingController).verify();
    expect(screen.queryByRole('navigation', { name: 'Meniu principal' })).toBeNull();
    expect(textOf(document.body)).not.toContain('Ioana Șerban');
    expect(localStorage.getItem('carservice.session')).toBe('open');
    expect(address()).toBe('/s');
  });

  it('says the same for every link that does not work', async () => {
    const { request } = await openLink();
    refuse(request, 404, 'LINK_NOT_VALID');

    expect(await screen.findByRole('heading', { name: 'Linkul nu mai este bun' })).toBeTruthy();
    expect(
      screen.getByText('A expirat, a fost oprit sau nu este întreg. Cere-i service-ului altul.'),
    ).toBeTruthy();
  });

  it('asks for the link when it was opened without its token', async () => {
    await openApp('/s');

    expect(await screen.findByRole('heading', { name: 'Deschide din nou linkul' })).toBeTruthy();
    TestBed.inject(HttpTestingController).expectNone(OPEN);
  });

  it('tries again after a lost connection, with the same link', async () => {
    const { user, request } = await openLink();
    loseConnection(request);

    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    const again = await nextRequest('POST', OPEN);
    expect(bodyOf(again)).toEqual({ token: 'token-1' });
  });

  it('says that nothing is finished yet', async () => {
    const { request } = await openLink();
    request.flush({ ...REPORT, jobs: [] });

    expect(await screen.findByText('Nicio lucrare terminată încă.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Descarcă PDF' })).toBeNull();
  });

  it('gives the PDF in the language on the screen', async () => {
    const saved = watchDownloads();
    const { user, request } = await openLink({ language: 'en' });
    request.flush(REPORT);
    await user.click(await screen.findByRole('button', { name: 'Download PDF' }));

    const file = await nextRequest('POST', `${OPEN}.pdf`);
    expect(queryOf(file)).toEqual({ language: 'EN' });
    expect(file.request.body).toEqual({ token: 'token-1' });
    file.flush(new Blob(['%PDF-1.7']));
    await waitFor(() => {
      expect(saved.map(({ name }) => name)).toEqual(['Work CJ12STF.pdf']);
    });
  });

  it('closes when the link was stopped meanwhile', async () => {
    const { user, request } = await openLink();
    request.flush(REPORT);
    await user.click(await screen.findByRole('button', { name: 'Descarcă PDF' }));
    (await nextRequest('POST', `${OPEN}.pdf`)).flush(errorFile(404, 'LINK_NOT_VALID'), {
      status: 404,
      statusText: 'Not Found',
    });

    expect(await screen.findByRole('heading', { name: 'Linkul nu mai este bun' })).toBeTruthy();
  });
});
