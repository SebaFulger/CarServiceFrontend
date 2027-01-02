import { afterNextRender, Directive, ElementRef, inject } from '@angular/core';

/** The heading of a page that lies over the app. A screen reader has to notice that everything else is gone. */
@Directive({ selector: 'h1[appCoverHeading]', host: { tabindex: '-1' } })
export class CoverHeading {
  constructor() {
    const heading = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => {
      heading.focus();
    });
  }
}
