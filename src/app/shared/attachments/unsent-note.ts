import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { PAGE_MEMORY } from '../../core/device/page-memory';
import { Session } from '../../core/session/session';

const KEY = 'carservice.unsent';

interface Note {
  readonly userId: string;
  /** The addresses of pages, once for every file that was not saved there. */
  readonly pages: readonly string[];
}

/**
 * A phone may close a page that is in the background, and the files that wait in it are gone then. This says
 * so when the page is back. It keeps how many there were and where, in this tab, and nothing about them.
 */
@Injectable({ providedIn: 'root' })
export class UnsentNote {
  private readonly session = inject(Session);
  /** A tab has a small storage of its own, but on a phone that goes with the app. */
  private readonly memory = inject(PAGE_MEMORY);
  /** What an earlier life of this page has left behind. */
  private readonly lost = linkedSignal(() =>
    this.memory === null ? read() : noteOf(this.memory.left().files),
  );
  private readonly user = computed(() => this.session.user()?.id);
  /** Both are of one person, and nothing of it goes on for the next. */
  private readonly unsent = linkedSignal<string | undefined, readonly string[]>({
    source: this.user,
    computation: () => [],
  });
  private readonly camera = linkedSignal<string | undefined, readonly string[]>({
    source: this.user,
    computation: () => [],
  });

  /** The pages where files were lost, once for each file, if they were of the person who is signed in. */
  readonly lostPages = computed(() => {
    const { userId, pages } = this.lost();
    return userId === this.user() ? pages : [];
  });

  /** The person knows, so it need not be said again. */
  dismiss(address: string): void {
    this.lost.update(({ userId, pages }) => ({
      userId,
      pages: pages.filter((page) => page !== address),
    }));
    this.keep();
  }

  write(unsent: readonly string[]): void {
    this.unsent.set(unsent);
    this.keep();
  }

  /**
   * The camera is open for this page, or closed again. It needs so much memory that a small phone may stop whatever is
   * behind it, and then the photo has nowhere to go.
   */
  expectPhoto(address?: string): void {
    this.camera.set(address === undefined ? [] : [address]);
    this.keep();
  }

  clear(): void {
    this.lost.set(NOTHING);
    this.unsent.set([]);
    this.camera.set([]);
    this.store(NOTHING);
  }

  private keep(): void {
    const userId = this.user();
    if (userId !== undefined) {
      this.store({ userId, pages: [...this.lostPages(), ...this.unsent(), ...this.camera()] });
    }
  }

  private store(note: Note): void {
    if (this.memory === null) {
      store(note);
    } else {
      this.memory.write('files', note.pages.length === 0 ? undefined : note);
    }
  }
}

const NOTHING: Note = { userId: '', pages: [] };

/** Storage can be blocked or full, and someone may have edited it. */
function read(): Note {
  try {
    return noteOf(JSON.parse(sessionStorage.getItem(KEY) ?? ''));
  } catch {
    return NOTHING;
  }
}

function noteOf(content: unknown): Note {
  const note = content as Partial<Note> | null | undefined;
  return Array.isArray(note?.pages) ? { userId: String(note.userId), pages: note.pages } : NOTHING;
}

function store(note: Note): void {
  try {
    if (note.pages.length === 0) {
      sessionStorage.removeItem(KEY);
    } else {
      sessionStorage.setItem(KEY, JSON.stringify(note));
    }
  } catch {
    // Then nobody is told. The browser still asks before the page is closed by hand.
  }
}
