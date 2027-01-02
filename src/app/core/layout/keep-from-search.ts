import { DestroyRef, inject } from '@angular/core';
import { Meta } from '@angular/platform-browser';

/** Keeps a page that belongs to one customer out of search engines. Call it where `inject` works. */
export function keepFromSearch(): void {
  const meta = inject(Meta);
  const tag = meta.addTag({ name: 'robots', content: 'noindex, nofollow' });
  inject(DestroyRef).onDestroy(() => {
    if (tag !== null) {
      meta.removeTagElement(tag);
    }
  });
}
