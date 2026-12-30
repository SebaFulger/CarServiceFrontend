import { DestroyRef, inject, Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { PhoneSystem } from './phone-system';

/** The events that we have sent ourselves. */
const copied = new WeakSet<Event>();

/**
 * Both systems keep the photos of the camera in files that are not encrypted, and iOS also a copy of whatever somebody
 * has chosen. So the page gets a copy that only the memory holds, before anything else hears of the photo, and the file
 * goes at once: also if the photo is refused later, or if somebody closes the camera, which leaves an empty one.
 */
@Injectable({ providedIn: 'root' })
export class CameraPhotos {
  private readonly app = inject(DestroyRef);

  start(): void {
    void this.delete();
    const ended = new AbortController();
    this.app.onDestroy(() => {
      ended.abort();
    });
    const options = { capture: true, signal: ended.signal };
    // On Android a file that is chosen stays where it was, and the page reads it there.
    const copiesAll = Capacitor.getPlatform() === 'ios';
    const isKept = ({ target }: Event) =>
      target instanceof HTMLInputElement &&
      target.type === 'file' &&
      (copiesAll || target.hasAttribute('capture'));
    document.addEventListener(
      'change',
      (event) => {
        if (isKept(event) && !copied.has(event)) {
          event.stopImmediatePropagation();
          void this.copy(event.target as HTMLInputElement);
        }
      },
      options,
    );
    document.addEventListener(
      'cancel',
      (event) => {
        if (isKept(event)) {
          void this.delete();
        }
      },
      options,
    );
  }

  /** Call it only while the camera is closed: it writes into one of these files. */
  async delete(): Promise<void> {
    await PhoneSystem.deletePhotos();
  }

  private async copy(field: HTMLInputElement): Promise<void> {
    const copies = new DataTransfer();
    try {
      for (const photo of field.files ?? []) {
        const { name, type, lastModified } = photo;
        copies.items.add(new File([await photo.arrayBuffer()], name, { type, lastModified }));
      }
      field.files = copies.files;
    } catch {
      // It cannot be read. The page finds out by itself and says so.
    }
    const changed = new Event('change', { bubbles: true });
    copied.add(changed);
    field.dispatchEvent(changed);
    await this.delete();
  }
}
