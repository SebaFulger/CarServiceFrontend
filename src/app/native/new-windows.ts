import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';

/**
 * A web view has no tabs. Our own pages that the browser would open in a new one open in place, and the question about
 * unsaved changes comes first. Capacitor hands every other address to the browser.
 */
@Injectable({ providedIn: 'root' })
export class NewWindows {
  private readonly router = inject(Router);

  start(): void {
    document.addEventListener(
      'click',
      (event) => {
        const link = (event.target as Element).closest<HTMLAnchorElement>('a[target="_blank"]');
        if (link?.href.startsWith(document.baseURI)) {
          event.preventDefault();
          event.stopPropagation();
          void this.router.navigateByUrl(link.href.slice(document.baseURI.length - 1));
        }
      },
      { capture: true },
    );
  }
}
