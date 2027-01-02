import { TestBed } from '@angular/core/testing';
import { eventually } from '../../testing/eventually';
import { FakePhone } from '../../testing/fake-phone';
import { install, openPhoneApp } from '../../testing/open-phone-app';
import { Session } from '../core/session/session';

const phone = new FakePhone('ios');

/** What jsdom lacks. */
class Transfer {
  readonly files: File[] = [];
  readonly items = { add: (file: File) => this.files.push(file) };
}

describe('files that the web view keeps on an iPhone', () => {
  beforeEach(() => {
    phone.reset();
    vi.stubGlobal('DataTransfer', Transfer);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  const times = (method: string) => phone.called(method).length;

  /** iOS copies whatever is chosen, as it was, and leaves the copy there. */
  it('go as soon as the page has read what somebody has chosen', async () => {
    const { CameraPhotos } = await import('./camera-photos');
    TestBed.inject(CameraPhotos).start();
    const input = document.createElement('input');
    input.type = 'file';
    let files: unknown = [new File(['one'], 'IMG_1.jpg'), new File(['two'], 'IMG_2.jpg')];
    Object.defineProperty(input, 'files', {
      get: () => files,
      set: (value: unknown) => {
        files = value;
      },
    });
    document.body.append(input);
    const seen: File[] = [];
    input.addEventListener('change', () => {
      expect(times('deletePhotos')).toBe(1);
      seen.push(...(files as File[]));
    });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await eventually(() => {
      expect(times('deletePhotos')).toBe(2);
    });

    expect(seen.map(({ name }) => name)).toEqual(['IMG_1.jpg', 'IMG_2.jpg']);
    expect(await seen[1].text()).toBe('two');
  });

  it('go at every start and at the end of every session, with the caches', async () => {
    install(phone, 'refresh-1');
    await openPhoneApp();
    expect([times('deletePhotos'), times('clearCaches')]).toEqual([1, 1]);

    TestBed.inject(Session).end();
    await eventually(() => {
      expect(times('clearCaches')).toBe(2);
      expect(times('deletePhotos')).toBeGreaterThan(1);
    });
  });
});
