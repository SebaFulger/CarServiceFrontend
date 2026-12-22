import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationInitStatus, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { currentUser, nextRequest, refuse, sessionOf } from '../../../testing/api';
import { appConfig } from '../../app.config';
import { Role } from '../api/models';
import { roleGuard, signedInGuard, signedOutGuard } from './guards';

@Component({ selector: 'app-test-vehicles', template: 'Vehicles' })
class Vehicles {}
@Component({ selector: 'app-test-team', template: 'Team' })
class Team {}
@Component({ selector: 'app-test-sign-in', template: 'Sign in' })
class SignIn {}
@Component({ selector: 'app-test-no-access', template: 'No access' })
class NoAccess {}

describe('route guards', () => {
  function returningUser(): void {
    localStorage.setItem('carservice.session', 'open');
    document.cookie = 'XSRF-TOKEN=csrf-1; path=/';
  }

  async function start(): Promise<RouterTestingHarness> {
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, provideHttpClientTesting()],
    });
    TestBed.inject(Router).resetConfig([
      { path: 'vehicles', component: Vehicles, canActivate: [signedInGuard] },
      { path: 'team', component: Team, canActivate: [signedInGuard, roleGuard('OWNER')] },
      { path: 'sign-in', component: SignIn, canActivate: [signedOutGuard] },
      { path: 'no-access', component: NoAccess },
    ]);
    await TestBed.inject(ApplicationInitStatus).donePromise;
    return RouterTestingHarness.create();
  }

  async function open(url: string, role?: Role): Promise<{ text: string; address: string }> {
    if (role !== undefined) {
      returningUser();
    }
    const harness = await start();
    const navigation = harness.navigateByUrl(url);
    if (role !== undefined) {
      (await nextRequest('POST', '/api/v1/auth/refresh')).flush(sessionOf(currentUser(role)));
    }
    await navigation;
    return {
      text: harness.routeNativeElement?.textContent ?? '',
      address: TestBed.inject(Router).url,
    };
  }

  it('sends a visitor to sign in and remembers the page', async () => {
    expect(await open('/vehicles?q=golf')).toEqual({
      text: 'Sign in',
      address: '/sign-in?returnUrl=%2Fvehicles%3Fq%3Dgolf',
    });
  });

  it('waits for the session to be restored before it decides', async () => {
    expect((await open('/vehicles', 'READ_ONLY')).text).toBe('Vehicles');
  });

  it('keeps someone who is signed in away from the sign-in page', async () => {
    expect((await open('/sign-in', 'MECHANIC')).address).toBe('/vehicles');
  });

  it('opens the team page for an owner', async () => {
    expect((await open('/team', 'OWNER')).text).toBe('Team');
  });

  it.each<Role>(['MECHANIC', 'READ_ONLY'])(
    'tells a %s that the page is not theirs',
    async (role) => {
      expect((await open('/team', role)).text).toBe('No access');
    },
  );

  it('sends someone whose session has ended to sign in', async () => {
    returningUser();
    const harness = await start();
    const navigation = harness.navigateByUrl('/vehicles?page=2');
    refuse(await nextRequest('POST', '/api/v1/auth/refresh'), 401, 'SESSION_ENDED');
    await navigation;

    expect(TestBed.inject(Router).url).toBe('/sign-in?returnUrl=%2Fvehicles%3Fpage%3D2');
  });
});
