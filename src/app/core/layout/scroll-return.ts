import { afterEveryRender, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router, Scroll } from '@angular/router';

/**
 * Going back leads to the place in the list that the person came from. The router scrolls there at once,
 * but by then the list is still on its way and the page too short. This scrolls as soon as it is not.
 */
@Injectable({ providedIn: 'root' })
export class ScrollReturn {
  private target?: number;

  constructor() {
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event instanceof NavigationStart) {
          this.target = undefined;
        } else if (event instanceof Scroll) {
          const top = event.position?.[1];
          this.target = top !== undefined && top > longestScroll() ? top : undefined;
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
