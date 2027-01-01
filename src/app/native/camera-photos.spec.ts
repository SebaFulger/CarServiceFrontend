import { TestBed } from '@angular/core/testing';
import { eventually } from '../../testing/eventually';
import { FakePhone } from '../../testing/fake-phone';

const phone = new FakePhone('android');

/** What jsdom lacks. */
class Transfer {
  readonly files: File[] = [];
  readonly items = { add: (file: File) => this.files.push(file) };
}

describe('the photos of the camera on Android', () => {
  beforeEach(async () => {
    phone.reset();
    vi.stubGlobal('DataTransfer', Transfer);
    const { CameraPhotos } = await import('./camera-photos');
    TestBed.inject(CameraPhotos).start();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  function field(isCamera = true): HTMLInputElement {
    const input = document.createElement('input');
    input.type = 'file';
    input.toggleAttribute('capture', isCamera);
    let files: unknown = [];
    Object.defineProperty(input, 'files', {
      get: () => files,
      set: (value: unknown) => {
        files = value;
      },
    });
    document.body.append(input);
    return input;
  }

  const deleted = () => phone.called('deletePhotos').length;

  it('are deleted at every start', () => {
    expect(deleted()).toBe(1);
  });

  it('come to the page as a copy, and only then the file goes', async () => {
    const input = field();
    const original = new File(['photo'], 'JPEG_1.jpg', { type: 'image/jpeg', lastModified: 7 });
    const read = vi.spyOn(original, 'arrayBuffer');
    input.files = [original] as unknown as FileList;
    const seen: File[] = [];
    input.addEventListener('change', () => {
      expect(read).toHaveBeenCalledTimes(1);
      expect(deleted()).toBe(1);
      seen.push(...(input.files ?? []));
    });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await eventually(() => {
      expect(deleted()).toBe(2);
    });

    expect(seen).toHaveLength(1);
    expect(seen[0]).not.toBe(original);
    expect(seen[0]).toMatchObject({ name: 'JPEG_1.jpg', type: 'image/jpeg', lastModified: 7 });
    expect(await seen[0].text()).toBe('photo');
  });

  it('go as well when they cannot be read, and the page hears of the photo to say so', async () => {
    const input = field();
    const broken = new File([''], 'JPEG_1.jpg');
    vi.spyOn(broken, 'arrayBuffer').mockRejectedValue(new Error('gone'));
    input.files = [broken] as unknown as FileList;
    const heard = vi.fn();
    input.addEventListener('change', heard);
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await eventually(() => {
      expect(deleted()).toBe(2);
    });
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('go when somebody closes the camera', async () => {
    field().dispatchEvent(new Event('cancel'));
    await eventually(() => {
      expect(deleted()).toBe(2);
    });
  });

  it('leave files alone that somebody has chosen', () => {
    const input = field(false);
    const heard = vi.fn();
    input.addEventListener('change', heard);
    input.dispatchEvent(new Event('change', { bubbles: true }));

    expect(heard).toHaveBeenCalledTimes(1);
    expect(deleted()).toBe(1);
  });
});
