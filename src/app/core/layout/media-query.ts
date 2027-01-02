import { DestroyRef, inject, Signal, signal } from '@angular/core';

/** Follows a media query. Call it while a service or component is being created. */
export function mediaQuery(query: string): Signal<boolean> {
  const list = matchMedia(query);
  const matches = signal(list.matches);
  const update = () => {
    matches.set(list.matches);
  };
  list.addEventListener('change', update);
  inject(DestroyRef).onDestroy(() => {
    list.removeEventListener('change', update);
  });
  return matches.asReadonly();
}
