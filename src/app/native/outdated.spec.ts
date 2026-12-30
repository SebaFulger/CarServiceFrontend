import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { refuse } from '../../testing/api';
import { FakePhone } from '../../testing/fake-phone';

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
});
