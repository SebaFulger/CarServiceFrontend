import { inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';

/**
 * Moves the focus to the heading of a new page, as a browser would start reading a new document.
 * A change of search text or page number is not a new page, and the first page of a visit is left alone.
 */
@Injectable({ providedIn: 'root' })
export class PageFocus {
  private heading?: HTMLElement;
  private path?: string;
  private due = false;

  constructor() {
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event instanceof NavigationEnd) {
          const path = event.urlAfterRedirects.split(/[?#]/, 1)[0];
          this.due = this.path !== undefined && this.path !== path;
          this.path = path;
          this.move();
        }
      });
  }

  /** A page announces its heading when it appears, before or after the navigation has ended. */
  headingAppeared(heading: HTMLElement): void {
    this.heading = heading;
    this.move();
  }

  headingLeft(heading: HTMLElement): void {
    if (this.heading === heading) {
      this.heading = undefined;
    }
  }

  private move(): void {
    if (this.due && this.heading !== undefined) {
      this.due = false;
      this.heading.focus({ preventScroll: true });
    }
  }
}
