import { ViewportScroller } from '@angular/common';
import { afterEveryRender, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationSkipped, NavigationStart, Router, Scroll } from '@angular/router';

/**
 * Opens a new page at its top. Going back leads to the place in the list that the person came from, as soon as the list has
 * arrived and the page is long enough. Whoever goes back and then stays on a form keeps their place in it.
 */
@Injectable({ providedIn: 'root' })
export class ScrollReturn {
  private target?: number;
  private stayed = false;

  constructor() {
    const router = inject(Router);
    const scroller = inject(ViewportScroller);
    // The browser would scroll before the page is there.
    scroller.setHistoryScrollRestoration('manual');
    router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.target = undefined;
      } else if (event instanceof NavigationSkipped) {
        // The router has put back the entry of the history that "back" had left. A link to the open page has another trigger.
        this.stayed = router.currentNavigation()?.trigger === 'popstate';
      } else if (event instanceof Scroll) {
        if (event.routerEvent instanceof NavigationSkipped && this.stayed) {
          return;
        }
        const position = event.position ?? [0, 0];
        scroller.scrollToPosition(position, { behavior: 'instant' });
        this.target = position[1] > longestScroll() ? position[1] : undefined;
      }
    });
    afterEveryRender({
      read: () => {
        if (this.target !== undefined && this.target <= longestScroll()) {
          window.scrollTo({ top: this.target, behavior: 'instant' });
          this.target = undefined;
        }
      },
    });
  }
}

function longestScroll(): number {
  const { scrollHeight, clientHeight } = document.documentElement;
  return scrollHeight - clientHeight;
}
