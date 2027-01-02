import { DOCUMENT } from '@angular/common';
import { inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, fromEvent } from 'rxjs';

/** Works whenever someone comes back to this tab or app. Another day may have begun meanwhile. Call it where `inject` works. */
export function onReturn(work: () => void): void {
  const document = inject(DOCUMENT);
  fromEvent(document, 'visibilitychange')
    .pipe(
      filter(() => document.visibilityState === 'visible'),
      takeUntilDestroyed(),
    )
    .subscribe(work);
}
