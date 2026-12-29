import { computed, inject, Injectable, signal } from '@angular/core';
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
  /** What an earlier life of this page has left behind. */
  private readonly lost = signal(read());
  private unsent: readonly string[] = [];

  /** The pages where files were lost, once for each file, if they were of the person who is signed in. */
  readonly lostPages = computed(() => {
    const { userId, pages } = this.lost();
    return userId === this.session.user()?.id ? pages : [];
  });

  /** The person knows, so it need not be said again. */
  dismiss(address: string): void {
    this.lost.update(({ userId, pages }) => ({
      userId,
      pages: pages.filter((page) => page !== address),
    }));
    this.write(this.unsent);
  }

  write(unsent: readonly string[]): void {
    this.unsent = unsent;
    const userId = this.session.user()?.id;
    if (userId !== undefined) {
      store({ userId, pages: [...this.lostPages(), ...unsent] });
    }
  }

  clear(): void {
    this.lost.set(NOTHING);
    this.unsent = [];
    store(NOTHING);
  }
}

const NOTHING: Note = { userId: '', pages: [] };

/** Storage can be blocked or full, and someone may have edited it. */
function read(): Note {
  try {
    const note = JSON.parse(sessionStorage.getItem(KEY) ?? '') as Partial<Note> | null;
    return Array.isArray(note?.pages)
      ? { userId: String(note.userId), pages: note.pages }
      : NOTHING;
  } catch {
    return NOTHING;
  }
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
