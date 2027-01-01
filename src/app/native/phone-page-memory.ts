import { App } from '@capacitor/app';
import { inject, Injectable, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { LeftBehind, PageMemory } from '../core/device/page-memory';
import { Folders } from './folders';
import { PersonFolder } from './person-folder';

const PAGE = 'page-';

/** In the folder of the person, because it may have a plate and the text of a job in it. */
@Injectable({ providedIn: 'root' })
export class PhonePageMemory implements PageMemory {
  private readonly folders = inject(Folders);
  private readonly found = signal<LeftBehind>({});
  private sitting?: AbortSignal;
  private folder?: Promise<PersonFolder>;
  /** What each file has in it, as far as that is known. */
  private written = new Map<keyof LeftBehind, string | undefined>();
  /** One after the other, so that the last word is the one that stays. */
  private last: Promise<unknown> = Promise.resolve();

  readonly left = this.found.asReadonly();
  /**
   * Android says at once that something else is in front, and up to a second later that the app has stopped, which is when it
   * may end it. So this also comes when only a question of the system lies on top.
   */
  readonly leaving = new Observable<void>((observer) => {
    const listener = App.addListener('pause', () => {
      observer.next();
    });
    return () => void listener.then((handle) => handle.remove());
  });

  /**
   * Call it as soon as it is known who is signed in. What is written after that is not from before this start.
   *
   * @param sitting When it ends, nobody is told anything. The files stay for the same person.
   */
  open(userId: string, sitting: AbortSignal): Promise<void> {
    if (sitting.aborted || this.sitting === sitting) {
      return Promise.resolve();
    }
    this.sitting = sitting;
    const opened = this.folders.of(userId);
    this.folder = opened;
    this.written = new Map();
    sitting.addEventListener('abort', () => {
      if (this.folder === opened) {
        this.folder = undefined;
        this.found.set({});
      }
    });
    const reading = this.last.then(async () => {
      const left = await contentOf(await opened);
      if (this.folder === opened) {
        this.found.set(left);
      }
    });
    this.last = reading.catch(() => undefined);
    return reading;
  }

  forget(part: keyof LeftBehind): void {
    this.found.update((left) => ({ ...left, [part]: undefined }));
  }

  write(part: keyof LeftBehind, content?: object): void {
    const { folder: opened, written } = this;
    const text = content && JSON.stringify(content);
    if (written.has(part) && written.get(part) === text) {
      return;
    }
    written.set(part, text);
    this.last = this.last
      .then(async () => {
        const folder = await opened;
        await (text === undefined
          ? folder?.delete(PAGE + part)
          : folder?.write(PAGE + part, new Blob([text])));
      })
      .catch(() => {
        // It is only for the worst case, and nobody can do anything about it. The next time there may be room.
        written.delete(part);
      });
  }
}

async function contentOf(folder: PersonFolder): Promise<LeftBehind> {
  const left: Record<string, unknown> = {};
  for (const name of folder.names().filter((name) => name.startsWith(PAGE))) {
    const file = await folder.read(name);
    left[name.slice(PAGE.length)] = file && JSON.parse(new TextDecoder().decode(file));
  }
  return left;
}
