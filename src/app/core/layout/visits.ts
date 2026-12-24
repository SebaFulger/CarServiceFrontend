import { Location } from '@angular/common';
import { effect, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationStart,
  Router,
} from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { Session } from '../session/session';

/** What this service adds to the state of a history entry: the path of the page behind it. */
interface Trace {
  readonly behind?: string;
}

/** Where the person has been, so that going back leads there and not to a fresh page. */
@Injectable({ providedIn: 'root' })
export class Visits {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  /** Not every navigation arrives. Without a signal the page behind may not be there to be shown. */
  private readonly outcomes = this.router.events.pipe(
    filter(
      (event) =>
        event instanceof NavigationEnd ||
        event instanceof NavigationError ||
        event instanceof NavigationCancel,
    ),
  );
  private readonly addresses = new Map<string, string>();
  /** The state of the history entry that "back", "forward" or a reload leads to. */
  private restored?: Trace | null;
  private current?: string;
  private behind?: string;

  constructor() {
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.restored = event.restoredState as Trace | null;
      } else if (event instanceof NavigationEnd) {
        this.remember(event);
      }
    });
    const session = inject(Session);
    effect(() => {
      // A search can contain a customer's name. The next person on this device must not see it.
      if (session.status() === 'anonymous') {
        this.addresses.clear();
      }
    });
  }

  /** The address of a list with the search, filters and page it was last seen with. */
  lastAddressOf(path: string): string {
    return this.addresses.get(path) ?? path;
  }

  /** True if the back button of the browser would lead to this path. */
  isBehind(path: string): boolean {
    return this.behind === path;
  }

  /** Goes back if the page is right behind this one, so that the history does not fill up. */
  async returnTo(address: string, options?: { readonly replaceUrl: boolean }): Promise<void> {
    if (this.isBehind(pathOf(address))) {
      const outcome = firstValueFrom(this.outcomes);
      this.location.back();
      await outcome;
    } else {
      await this.router.navigateByUrl(address, options);
    }
  }

  private remember({ urlAfterRedirects }: NavigationEnd): void {
    const navigation = this.router.currentNavigation();
    if (navigation === null || navigation.extras.skipLocationChange) {
      return;
    }
    if (this.restored) {
      this.behind = this.restored.behind;
    } else if (!navigation.extras.replaceUrl) {
      this.behind = this.current;
    }
    this.leaveTrace();
    this.current = pathOf(urlAfterRedirects);
    this.addresses.set(this.current, urlAfterRedirects);
  }

  /** Only the entry itself still knows after a reload what is behind it. */
  private leaveTrace(): void {
    const state = this.location.getState() as Trace | null;
    if (state?.behind !== this.behind) {
      const { behind } = this;
      this.location.replaceState(this.location.path(true), '', { ...state, behind });
    }
  }
}

function pathOf(address: string): string {
  return address.split(/[?#]/, 1)[0];
}
