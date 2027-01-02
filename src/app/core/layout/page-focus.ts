import { afterEveryRender, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { fromEvent } from 'rxjs';
import { pathOf } from './path-of';

/**
 * Moves the focus to the heading of a new page, as a browser would start reading a new document.
 * A change of search text or page number is not a new page, and the first page of a visit is left alone.
 * The heading also takes over from a button that disappears when it is pressed, such as "try again".
 */
@Injectable({ providedIn: 'root' })
export class PageFocus {
  private heading?: HTMLElement;
  private path?: string;
  private due = false;
  private focused?: EventTarget | null;

  constructor() {
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event instanceof NavigationEnd) {
          const path = pathOf(event.urlAfterRedirects);
          this.due = this.path !== undefined && this.path !== path;
          this.path = path;
          this.move();
        }
      });
    fromEvent(document, 'focusin')
      .pipe(takeUntilDestroyed())
      .subscribe(({ target }) => {
        this.focused = target;
      });
    afterEveryRender({
      read: () => {
        this.takeOver();
      },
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

  /** Without this the keyboard would start again at the top of the document. */
  private takeOver(): void {
    if (this.focused instanceof HTMLElement && !this.focused.isConnected) {
      this.focused = undefined;
      if (document.activeElement === document.body) {
        this.heading?.focus({ preventScroll: true });
      }
    }
  }

  private move(): void {
    if (this.due && this.heading !== undefined) {
      this.due = false;
      this.heading.focus({ preventScroll: true });
    }
  }
}
