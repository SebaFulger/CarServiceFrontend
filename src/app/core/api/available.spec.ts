import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Available } from './available';

const FEATURES = '/api/v1/features';

describe('Available', () => {
  let http: HttpTestingController;
  let available: Available;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    TestBed.configureTestingModule({ providers: [provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    available = TestBed.inject(Available);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks once a minute, however many pages want to know', () => {
    available.ask();
    available.ask();
    http.expectOne(FEATURES).flush({ registration: false, uploads: true });
    vi.advanceTimersByTime(59_000);
    available.ask();
    http.expectNone(FEATURES);
    expect(available.registration()).toBe(false);

    vi.advanceTimersByTime(2000);
    available.ask();
    http.expectOne(FEATURES).flush({ registration: true, uploads: true });
    expect(available.registration()).toBe(true);
  });

  it('counts everything as on when nobody can say, and asks the next time', () => {
    available.ask();
    http.expectOne(FEATURES).error(new ProgressEvent('error'));

    expect([available.registration(), available.uploads()]).toEqual([true, true]);
    available.ask();
    http.expectOne(FEATURES);
  });
});
