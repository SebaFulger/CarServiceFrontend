import { DOCUMENT, inject, Injectable } from '@angular/core';

/** Loads the whole app again. Everything held in memory is gone after that. */
@Injectable({ providedIn: 'root' })
export class AppRestart {
  private readonly location = inject(DOCUMENT).location;

  here(): void {
    this.location.reload();
  }

  at(url: string, { replaceUrl } = { replaceUrl: false }): void {
    if (replaceUrl) {
      this.location.replace(url);
    } else {
      this.location.assign(url);
    }
  }
}
