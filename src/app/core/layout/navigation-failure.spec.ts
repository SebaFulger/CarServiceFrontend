import { Component, ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Route, Router } from '@angular/router';
import { screen, waitFor } from '@testing-library/dom';
import { EMPTY } from 'rxjs';
import { address, openApp } from '../../../testing/open-app';
import { routes } from '../../app.routes';
import { AppRestart } from './app-restart';
import { PreloadWhenSignedIn } from './preload-when-signed-in';

const BUG = new Error('A bug in a page');

@Component({ template: '' })
class BrokenPage {
  constructor() {
    throw BUG;
  }
}

describe('NavigationFailure', () => {
  it('reports why a page did not open before it starts the app again at that address', async () => {
    await openApp('/vehicles', { as: 'MECHANIC' });
    await screen.findByRole('heading', { level: 1, name: 'Mașini' });
    const report = vi
      .spyOn(TestBed.inject(ErrorHandler), 'handleError')
      .mockImplementation(() => undefined);
    const restart = vi.spyOn(TestBed.inject(AppRestart), 'at').mockImplementation(() => undefined);
    const router = TestBed.inject(Router);
    router.config.unshift({ path: 'broken', component: BrokenPage });

    await router.navigateByUrl('/broken');

    expect(report).toHaveBeenCalledExactlyOnceWith(BUG);
    expect(restart).toHaveBeenCalledExactlyOnceWith('/broken');
  });

  /** What the browser reports when a file of the app cannot be fetched. */
  function failToDownload(path: string): void {
    const pages = routes.flatMap((route) => [route, ...(route.children ?? [])]);
    const page = pages.find((route) => route.path === path) as Required<Route>;
    vi.spyOn(page, 'loadComponent').mockRejectedValue(new TypeError('Failed to fetch'));
  }

  it('says that the first page did not open, and starts again on request', async () => {
    failToDownload('register');
    const user = await openApp('/register');
    const restart = vi.spyOn(TestBed.inject(AppRestart), 'here').mockReturnValue();

    await screen.findByRole('heading', { level: 1, name: 'Pagina nu s-a deschis' });
    expect(screen.getByRole('alert').textContent).toContain('Serverul nu răspunde acum.');
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));

    expect(restart).toHaveBeenCalledOnce();
  });

  it('stays on the page and says why when there is no signal for the next one', async () => {
    failToDownload('account');
    vi.spyOn(PreloadWhenSignedIn.prototype, 'preload').mockReturnValue(EMPTY);
    const user = await openApp('/vehicles', { as: 'MECHANIC' });
    vi.spyOn(TestBed.inject(ErrorHandler), 'handleError').mockReturnValue();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    await user.click(await screen.findByRole('link', { name: /Cont/ }));

    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toBe(
        'Nu ajungem la server. Verifică internetul și încearcă din nou.',
      );
    });
    expect(address()).toBe('/vehicles');
    expect(screen.getByRole('heading', { level: 1, name: 'Mașini' })).toBeTruthy();
  });
});
