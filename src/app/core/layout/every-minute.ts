import { DestroyRef, inject } from '@angular/core';

const MINUTE_MS = 60_000;

/** Works again every minute, for a page that lies open while the day goes on. Call it where `inject` works. */
export function everyMinute(work: () => void): void {
  const timer = setInterval(work, MINUTE_MS);
  inject(DestroyRef).onDestroy(() => {
    clearInterval(timer);
  });
}
