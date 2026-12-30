import { signal } from '@angular/core';
import { Subject } from 'rxjs';
import { LeftBehind, PageMemory } from '../app/core/device/page-memory';

/** What the page of a phone writes down. `restart` is what happens when the phone stops the app. */
export class FakePageMemory implements PageMemory {
  readonly left = signal<LeftBehind>({});
  readonly leaving = new Subject<void>();
  readonly written: Partial<Record<keyof LeftBehind, unknown>> = {};

  forget(part: keyof LeftBehind): void {
    this.left.update((left) => ({ ...left, [part]: undefined }));
  }

  write(part: keyof LeftBehind, content?: object): void {
    this.written[part] = content && (JSON.parse(JSON.stringify(content)) as unknown);
  }

  restart(): void {
    this.left.set({ ...this.written });
  }
}
