import { effect, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, UrlTree } from '@angular/router';
import { Session } from '../session/session';

/** Remembers the search, filters and page of each list, so that going back does not start over. */
@Injectable({ providedIn: 'root' })
export class LastVisited {
  private readonly router = inject(Router);
  private readonly addresses = new Map<string, string>();

  constructor() {
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationEnd) {
        const address = event.urlAfterRedirects;
        this.addresses.set(address.split(/[?#]/, 1)[0], address);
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

  addressOf(path: string): UrlTree {
    return this.router.parseUrl(this.addresses.get(path) ?? path);
  }
}
