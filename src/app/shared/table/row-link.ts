import { Directive, ElementRef, inject } from '@angular/core';

/** Makes a whole table row open the first link in it. Keyboards and screen readers use the link. */
@Directive({ selector: 'tr[appRowLink]', host: { '(click)': 'open($event)' } })
export class RowLink {
  private readonly row = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected open(event: MouseEvent): void {
    const control = event.target instanceof Element && event.target.closest('a, button');
    const selecting = document.getSelection()?.isCollapsed === false;
    if (!control && !selecting) {
      // Repeats the keys that were held, so a new tab opens as it would from the link.
      this.row.querySelector('a')?.dispatchEvent(new MouseEvent('click', event));
    }
  }
}
