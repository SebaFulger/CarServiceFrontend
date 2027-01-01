import { TestBed } from '@angular/core/testing';
import { eventually } from '../../testing/eventually';
import { FakePhone } from '../../testing/fake-phone';
import { drawPhotos, jpeg } from '../../testing/photos';

const phone = new FakePhone('android');

describe('reading a plate with the camera', () => {
  /** What a person does with the camera, or nothing if it must not open. */
  let useCamera: ((field: HTMLInputElement) => void) | undefined;
  let opened: HTMLInputElement[];

  beforeEach(() => {
    phone.reset();
    drawPhotos();
    opened = [];
    useCamera = take;
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (
      this: HTMLInputElement,
    ) {
      opened.push(this);
      setTimeout(() => useCamera?.(this));
    });
  });

  function take(field: HTMLInputElement): void {
    Object.defineProperty(field, 'files', { value: [jpeg()] });
    field.dispatchEvent(new Event('change'));
  }

  const close = (field: HTMLInputElement) => {
    field.dispatchEvent(new Event('cancel'));
  };

  async function read(what: 'plate' | 'vin' = 'plate') {
    const { PhonePlateReader } = await import('./phone-plate-reader');
    return TestBed.inject(PhonePlateReader).read(what);
  }

  it('takes one photo with the camera at the back and gives back what it may be', async () => {
    phone.text = [['CJ 12 STF'], ['CJ 12 STE'], ['CJ 12 STF']];

    expect(await read()).toEqual({ outcome: 'found', candidates: ['CJ12STF', 'CJ12STE'] });
    expect(opened).toHaveLength(1);
    expect(opened[0].accept).toBe('image/*');
    expect(opened[0].getAttribute('capture')).toBe('environment');
    // The photo goes to the reader, smaller than it was, and nothing of it stays in the page.
    expect(phone.called('read')).toHaveLength(1);
    expect(document.querySelector('input')).toBeNull();
  });

  it('looks for a VIN where a VIN is wanted', async () => {
    phone.text = [['E UU1KSD0A658123456', 'CJ 12 STF']];
    expect(await read('vin')).toEqual({ outcome: 'found', candidates: ['UU1KSD0A658123456'] });
  });

  it('says so when there is nothing to read', async () => {
    phone.text = [['DACIA']];
    expect(await read()).toEqual({ outcome: 'nothing' });
  });

  it('knows that somebody has changed their mind', async () => {
    useCamera = close;
    expect(await read()).toEqual({ outcome: 'cancelled' });
    expect(phone.called('read')).toEqual([]);
  });

  it('knows that somebody has refused the camera when asked', async () => {
    phone.camera = 'unknown';
    useCamera = close;
    expect(await read()).toEqual({ outcome: 'refused' });
  });

  it('does not open a camera that was refused for good', async () => {
    phone.camera = 'refused';
    expect(await read()).toEqual({ outcome: 'refused' });
    expect(opened).toEqual([]);
  });

  it('goes on where a web view says nothing about a closed camera', async () => {
    vi.useFakeTimers();
    try {
      useCamera = undefined;
      const reading = read();
      await eventually(() => {
        expect(opened).toHaveLength(1);
      });
      phone.tell('appStateChange', { isActive: false });
      phone.tell('appStateChange', { isActive: true });
      await vi.advanceTimersByTimeAsync(3000);

      expect(await reading).toEqual({ outcome: 'cancelled' });
    } finally {
      vi.useRealTimers();
    }
  });
});
