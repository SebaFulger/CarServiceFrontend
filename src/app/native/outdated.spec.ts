import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen } from '@testing-library/dom';
import { refuse } from '../../testing/api';
import { FakePhone } from '../../testing/fake-phone';
import { openPhoneApp } from '../../testing/open-phone-app';

new FakePhone('android');

describe('the version of the app', () => {
  async function send(url: string) {
    const { Outdated, versionInterceptor } = await import('./outdated');
    document.head.insertAdjacentHTML('beforeend', '<meta name="app-version" content="1.4.0" />');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([versionInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    TestBed.inject(HttpClient)
      .get(url)
      .subscribe({ error: () => undefined });
    return {
      request: TestBed.inject(HttpTestingController).expectOne(url),
      outdated: TestBed.inject(Outdated),
    };
  }

  afterEach(() => {
    document.head.querySelector('meta[name="app-version"]')?.remove();
  });

  it('is in every request to our server', async () => {
    const { request, outdated } = await send('/api/v1/vehicles');
    expect(request.request.headers.get('X-Client-Version')).toBe('android/1.4.0');
    request.flush({});
    expect(outdated.yes()).toBe(false);
  });

  it('is nobody else’s business', async () => {
    const { request } = await send('https://files.test/photo');
    expect(request.request.headers.has('X-Client-Version')).toBe(false);
  });

  it('is too old once the server says so', async () => {
    const { request, outdated } = await send('/api/v1/vehicles');
    refuse(request, 426, 'CLIENT_TOO_OLD');
    expect(outdated.yes()).toBe(true);
  });

  describe('that is too old leads to the store', () => {
    afterEach(() => {
      document.head.querySelector('meta[name="play-store-id"]')?.remove();
      document.body.replaceChildren();
    });

    async function tooOld(id: string) {
      const tag = `<meta name="play-store-id" content="${id}" />`;
      document.head.insertAdjacentHTML('beforeend', tag);
      await openPhoneApp();
      const { Outdated } = await import('./outdated');
      TestBed.inject(Outdated).set();
      await screen.findByRole('heading', { name: 'Aplicația trebuie actualizată' });
      return screen.queryByRole('button', { name: 'Deschide magazinul de aplicații' });
    }

    it('if the store has it', async () => {
      expect(await tooOld('ro.carservice.app')).not.toBeNull();
    });

    it('but not from an app for staging, which no store has', async () => {
      expect(await tooOld('')).toBeNull();
    });
  });
});
