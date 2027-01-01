import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { PageFocus } from './page-focus';

/** Marks the one heading that names the page. It gets the focus after navigation. */
@Directive({ selector: 'h1[appPageHeading]', host: { tabindex: '-1' } })
export class PageHeading {
  constructor() {
    const heading = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const focus = inject(PageFocus);
    afterNextRender(() => {
      focus.headingAppeared(heading);
    });
    inject(DestroyRef).onDestroy(() => {
      focus.headingLeft(heading);
    });
  }
}
