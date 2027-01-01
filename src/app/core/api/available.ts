import { computed, inject, Injectable, signal } from '@angular/core';
import { Features } from './models';
import { PlatformApi } from './platform-api';

/** The API asks for no more than that (ADR 0030). */
const GOOD_FOR_MS = 60_000;

/**
 * What a platform admin has switched off, for pages that say so before somebody fills in a form or takes a photo. Until the
 * answer is here, and if there is none, everything counts as on: the API still refuses.
 */
@Injectable({ providedIn: 'root' })
export class Available {
  private readonly platformApi = inject(PlatformApi);
  private readonly features = signal<Features | undefined>(undefined);
  private askedAt = -Infinity;

  readonly registration = computed(() => this.features()?.registration !== false);
  readonly uploads = computed(() => this.features()?.uploads !== false);

  /** Call it when a page opens that wants to know. */
  ask(): void {
    if (Date.now() - this.askedAt < GOOD_FOR_MS) {
      return;
    }
    this.askedAt = Date.now();
    this.platformApi.features().subscribe({
      next: (features) => {
        this.features.set(features);
      },
      error: () => {
        this.askedAt = -Infinity;
        this.features.set(undefined);
      },
    });
  }
}
