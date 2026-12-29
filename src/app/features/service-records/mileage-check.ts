import { computed, inject, Signal } from '@angular/core';
import { forkJoin, map, Observable } from 'rxjs';
import { loader } from '../../core/api/loader';
import { ServiceRecord } from '../../core/api/models';
import { ServiceRecordsApi } from '../../core/api/service-records-api';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';

interface Question {
  readonly vehicleId: string;
  readonly day: string;
  /** The work that is being corrected, which does not count against itself. */
  readonly self?: string;
}

interface History {
  /** The last known mileage of the car. */
  readonly known?: number;
  /** Whether this would be the newest work on the car. */
  readonly newest: boolean;
}

/**
 * Warns before saving that a mileage is lower than the last known one, which takes an owner and a reason
 * (ADR 0014). It speaks only of the newest work. An older day has neighbours to be compared with, and that is
 * left to the server, which decides in any case.
 */
export class MileageCheck {
  private readonly recordsApi = inject(ServiceRecordsApi);
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly formats = inject(Formats);
  private readonly t = inject(Texts).t;

  private readonly history = loader(
    computed(
      () => {
        const vehicleId = this.vehicleId();
        const day = this.day();
        // A date is there as soon as its year has one digit.
        return vehicleId === undefined || day < '1950'
          ? undefined
          : { vehicleId, day, self: this.record()?.id };
      },
      { equal: isSame },
    ),
    (question) => this.ask(question),
  );
  /** The last known mileage of the car. */
  readonly known = computed(() => this.history.data()?.known);

  constructor(
    private readonly vehicleId: Signal<string | undefined>,
    private readonly day: Signal<string>,
    private readonly record: Signal<ServiceRecord | undefined>,
  ) {}

  /** Why this mileage does not fit, in words, or nothing as far as the page can tell. */
  conflictWith(mileage: number): string | undefined {
    const record = this.record();
    const unchanged = record?.mileageKm === mileage && record.serviceDate === this.day();
    const { newest = false, known = 0 } = this.history.data() ?? {};
    return newest && !unchanged && known > mileage
      ? this.t('mileage.known', { mileage: this.formats.kilometres(known) })
      : undefined;
  }

  private ask({ vehicleId, day, self }: Question): Observable<History> {
    return forkJoin({
      vehicle: this.vehiclesApi.get(vehicleId),
      // This day and later. The work itself may be one of the two.
      since: this.recordsApi.list({
        vehicleId,
        from: day,
        sort: 'SERVICE_DATE',
        direction: 'DESC',
        page: 0,
        size: 2,
      }),
    }).pipe(
      map(({ vehicle, since }) => ({
        known: vehicle.mileageKm,
        // New work comes after everything of its day. Which of two older ones did, only the server knows.
        newest: !since.items.some(
          ({ id, serviceDate }) => id !== self && (self !== undefined || serviceDate > day),
        ),
      })),
    );
  }
}

function isSame(one: Question | undefined, other: Question | undefined): boolean {
  return (
    one?.vehicleId === other?.vehicleId && one?.day === other?.day && one?.self === other?.self
  );
}
