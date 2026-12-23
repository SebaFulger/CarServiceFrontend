import { Component, ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { screen } from '@testing-library/dom';
import { openApp } from '../../../testing/open-app';
import { AppRestart } from './app-restart';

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
});
