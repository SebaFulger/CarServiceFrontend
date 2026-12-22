import { Location } from '@angular/common';
import { effect, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { Session } from '../session/session';

/** Where the person has been, so that going back leads there and not to a fresh page. */
@Injectable({ providedIn: 'root' })
export class Visits {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly arrivals = this.router.events.pipe(
    filter((event) => event instanceof NavigationEnd),
  );
  private readonly addresses = new Map<string, string>();
  /** What was behind each page in the history of the browser, by the id of the navigation. */
  private readonly pagesBehind = new Map<number, string | undefined>();
  /** The navigation that the back or forward button returns to. */
  private returningTo?: number;
  private current?: string;
  private behind?: string;

  constructor() {
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.returningTo = event.restoredState?.navigationId;
      } else if (event instanceof NavigationEnd) {
        this.remember(event);
      }
    });
    const session = inject(Session);
    effect(() => {
      // A search can contain a customer's name. The next person on this device must not see it.
      if (session.status() === 'anonymous') {
        this.addresses.clear();
        this.pagesBehind.clear();
      }
    });
  }

  /** The address of a list with the search, filters and page it was last seen with. */
  lastAddressOf(path: string): string {
    return this.addresses.get(path) ?? path;
  }

  /** True if the back button of the browser would lead to this path. */
  isBehind(path: string): boolean {
    return this.behind !== undefined && pathOf(this.behind) === path;
  }

  /** Goes back if the page is right behind this one, so that the history does not fill up. */
  async returnTo(address: string, options?: { readonly replaceUrl: boolean }): Promise<void> {
    if (this.isBehind(pathOf(address))) {
      const arrival = firstValueFrom(this.arrivals);
      this.location.back();
      await arrival;
    } else {
      await this.router.navigateByUrl(address, options);
    }
  }

  private remember({ id, urlAfterRedirects }: NavigationEnd): void {
    const navigation = this.router.currentNavigation();
    if (navigation === null || navigation.extras.skipLocationChange) {
      return;
    }
    if (navigation.trigger !== 'imperative') {
      // Unknown for a page from before the last reload.
      this.behind =
        this.returningTo === undefined ? undefined : this.pagesBehind.get(this.returningTo);
    } else if (!navigation.extras.replaceUrl) {
      this.behind = this.current;
    }
    this.pagesBehind.set(id, this.behind);
    this.current = urlAfterRedirects;
    this.addresses.set(pathOf(urlAfterRedirects), urlAfterRedirects);
  }
}

function pathOf(address: string): string {
  return address.split(/[?#]/, 1)[0];
}
