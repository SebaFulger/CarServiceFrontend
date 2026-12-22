import { Location } from '@angular/common';
import { effect, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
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
  private current?: string;
  private behind?: string;

  constructor() {
    this.arrivals.pipe(takeUntilDestroyed()).subscribe(({ urlAfterRedirects }) => {
      this.remember(urlAfterRedirects);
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

  private remember(address: string): void {
    const navigation = this.router.currentNavigation();
    if (navigation === null || navigation.extras.skipLocationChange) {
      return;
    }
    if (navigation.trigger !== 'imperative') {
      // The back and forward buttons can lead anywhere, and the browser does not say what is behind.
      this.behind = undefined;
    } else if (!navigation.extras.replaceUrl) {
      this.behind = this.current;
    }
    this.current = address;
    this.addresses.set(pathOf(address), address);
  }
}

function pathOf(address: string): string {
  return address.split(/[?#]/, 1)[0];
}
