import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ErrorHandler, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { filter, firstValueFrom, fromEvent, merge, skip } from 'rxjs';
import { VehicleSummary } from '../../core/api/models';
import { toProblem } from '../../core/api/problem';
import { RemindersApi } from '../../core/api/reminders-api';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { formatPlate } from '../plate/format-plate';

/** How long a call can be taken back. The server has no way to do that afterwards. */
const TIME_TO_UNDO_MS = 5000;

interface Call {
  readonly vehicle: VehicleSummary;
  /** `open`: it can still be taken back. `sent`: the server knows, and the list is being loaded again. */
  readonly state: 'open' | 'sending' | 'sent' | 'failed';
  readonly problem?: string;
  readonly timer?: ReturnType<typeof setTimeout>;
}

/**
 * Calls to customers that somebody has just noted. They are sent after some seconds in which they can be taken back,
 * whatever page is open by then, and at once if this one is about to be closed.
 */
@Injectable({ providedIn: 'root' })
export class NotedCalls {
  private readonly remindersApi = inject(RemindersApi);
  private readonly session = inject(Session);
  private readonly overlays = inject(Overlays);
  private readonly problemTexts = inject(ProblemTexts);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly t = inject(Texts).t;

  private readonly calls = signal<ReadonlyMap<string, Call>>(new Map());
  private readonly count = signal(0);
  /** The cars that are on the screen, where whatever happens can be seen. */
  private readonly shown = new Set<string>();

  /** Changes with every call that the server has noted. Whatever shows whom to call is old then. */
  readonly sent = this.count.asReadonly();

  constructor() {
    const document = inject(DOCUMENT);
    // A phone may end an app in the background without another word, so its last one is that it goes there.
    merge(
      fromEvent(document, 'visibilitychange').pipe(
        filter(() => document.visibilityState === 'hidden'),
      ),
      fromEvent(window, 'pagehide'),
    )
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        for (const { vehicle } of this.open()) {
          void this.sendOnTheWayOut(vehicle);
        }
      });
  }

  of(vehicleId: string): Call | undefined {
    return this.calls().get(vehicleId);
  }

  note(vehicle: VehicleSummary): void {
    const timer = setTimeout(() => void this.send(vehicle), TIME_TO_UNDO_MS);
    this.set({ vehicle, state: 'open', timer });
    // Whoever comes next must not send what this person has noted.
    const givenUp = () => {
      clearTimeout(timer);
      this.forget(vehicle.id);
    };
    this.session.sitting.addEventListener('abort', givenUp, { once: true });
  }

  takeBack(vehicleId: string): void {
    const call = this.of(vehicleId);
    if (call?.state === 'open') {
      clearTimeout(call.timer);
      this.forget(vehicleId);
    }
  }

  /** For whoever is about to sign out. Afterwards nothing of theirs can be sent. */
  async sendNow(): Promise<void> {
    await Promise.all(this.open().map(({ vehicle }) => this.send(vehicle)));
  }

  appeared(vehicleId: string): void {
    this.shown.add(vehicleId);
  }

  left(vehicleId: string): void {
    this.shown.delete(vehicleId);
    const state = this.of(vehicleId)?.state;
    if (state === 'sent' || state === 'failed') {
      this.forget(vehicleId);
    }
  }

  private open(): Call[] {
    return [...this.calls().values()].filter(({ state }) => state === 'open');
  }

  private async send(vehicle: VehicleSummary): Promise<void> {
    this.beginSending(vehicle);
    try {
      await firstValueFrom(this.remindersApi.noteCall(vehicle.id));
      this.arrived(vehicle);
    } catch (error) {
      if (!(error instanceof HttpErrorResponse)) {
        this.errorHandler.handleError(error);
      }
      this.fail(vehicle, error);
    }
  }

  private async sendOnTheWayOut(vehicle: VehicleSummary): Promise<void> {
    const { accessToken, sitting } = this.session;
    this.beginSending(vehicle);
    const isNoted =
      accessToken !== undefined &&
      (await this.remindersApi.noteCallOnTheWayOut(vehicle.id, accessToken));
    if (sitting.aborted) {
      // Whoever is signed in by now must not send it for them.
      return;
    }
    if (isNoted) {
      this.arrived(vehicle);
    } else {
      // The page is still here after all, and the session may only have to be renewed.
      await this.send(vehicle);
    }
  }

  private beginSending(vehicle: VehicleSummary): void {
    clearTimeout(this.of(vehicle.id)?.timer);
    this.set({ vehicle, state: 'sending' });
  }

  private arrived(vehicle: VehicleSummary): void {
    if (this.shown.has(vehicle.id)) {
      this.set({ vehicle, state: 'sent' });
    } else {
      this.forget(vehicle.id);
    }
    this.count.update((count) => count + 1);
  }

  private fail(vehicle: VehicleSummary, error: unknown): void {
    const problem = this.t('due.noteFailed', {
      plate: formatPlate(vehicle.licensePlate),
      problem: this.problemTexts.describe(toProblem(error)),
    });
    if (this.shown.has(vehicle.id)) {
      this.set({ vehicle, state: 'failed', problem });
    } else {
      this.forget(vehicle.id);
      void this.overlays.notify(problem);
    }
  }

  private set(call: Call): void {
    this.calls.update((calls) => new Map(calls).set(call.vehicle.id, call));
  }

  private forget(vehicleId: string): void {
    this.calls.update((calls) => new Map([...calls].filter(([id]) => id !== vehicleId)));
  }
}

/** Works whenever the server has noted a call. Call it where `inject` works. */
export function onCallNoted(work: () => void): void {
  toObservable(inject(NotedCalls).sent).pipe(skip(1), takeUntilDestroyed()).subscribe(work);
}
