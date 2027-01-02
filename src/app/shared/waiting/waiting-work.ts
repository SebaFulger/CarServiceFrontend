import { computed, inject, Injectable } from '@angular/core';
import { OUTBOX, Waiting } from '../../core/device/outbox';

/** Which jobs on the screen have not reached the server as they are shown. */
@Injectable({ providedIn: 'root' })
export class WaitingWork {
  private readonly outbox = inject(OUTBOX);
  private readonly byRecord = computed(
    () =>
      new Map(
        this.outbox
          ?.entries()
          .filter(({ kind }) => kind !== 'photo')
          .map((entry) => [entry.recordId, entry]),
      ),
  );

  /** The job itself, not its photos. */
  of(recordId: string): Waiting | undefined {
    return this.byRecord().get(recordId);
  }
}
