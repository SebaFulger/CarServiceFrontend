import { computed, inject, Signal, signal } from '@angular/core';
import { forkJoin, map, Observable } from 'rxjs';
import { loader } from '../../core/api/loader';
import { ServiceRecord } from '../../core/api/models';
import { ServiceRecordsApi } from '../../core/api/service-records-api';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { Session } from '../../core/session/session';
import { readKilometres } from '../../shared/forms/numbers';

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
 * Whether the mileage of a form fits its car, and what there is to do if not: an owner gives a reason (ADR 0014).
 * Before saving it warns of one that is lower than the last known one, and speaks only of the newest work. An
 * older day has neighbours to be compared with, and that is left to the server, which decides in any case.
 */
export class MileageCheck {
  private readonly recordsApi = inject(ServiceRecordsApi);
  private readonly session = inject(Session);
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
  /** The mileage once it is typed in full. The first digits of any number are too few kilometres. */
  private readonly settled = signal('');
  /** What the server has refused. Its word counts, and what is said before is only a warning. */
  private readonly refused = signal('');
  private readonly isRefused = computed(
    () => this.refused() !== '' && this.refused() === this.attemptOf(this.settled()),
  );
  /** Why the mileage does not fit, as far as anyone knows. */
  private readonly conflict = computed(() => {
    const mileage = readKilometres(this.settled());
    const known = 'value' in mileage ? this.conflictWith(mileage.value) : undefined;
    return known ?? (this.isRefused() ? this.t('problem.mileageConflict') : undefined);
  });

  /** The last known mileage of the car, in words. */
  readonly known = computed(() => {
    const known = this.history.data()?.known;
    return known === undefined
      ? undefined
      : this.t('mileage.last', { mileage: this.formats.kilometres(known) });
  });
  /** Says as well what a mechanic can do, until the field itself says it. */
  readonly warning = computed(() => {
    const conflict = this.conflict() ?? '';
    return conflict === '' || this.session.isOwner() || this.isRefused()
      ? conflict
      : `${conflict} ${this.t('mileage.conflict')}`;
  });
  readonly reasonOffered = computed(() => this.session.isOwner() && this.conflict() !== undefined);
  readonly reasonRequired = computed(() => this.session.isOwner() && this.isRefused());

  constructor(
    private readonly vehicleId: Signal<string | undefined>,
    private readonly day: Signal<string>,
    private readonly record: Signal<ServiceRecord | undefined>,
  ) {}

  /** Nobody is typing this mileage any more. */
  settle(mileage: string): void {
    this.settled.set(mileage);
  }

  /** The server has refused this mileage. */
  refuse(mileage: string): void {
    this.refused.set(this.attemptOf(mileage));
  }

  /** The car, the day and the mileage are what the server judges. */
  private attemptOf(mileage: string): string {
    const reading = readKilometres(mileage);
    const value = 'value' in reading ? reading.value : '';
    return [this.vehicleId(), this.day(), value].join(' ');
  }

  /** Why this mileage does not fit, in words, or nothing as far as the page can tell. */
  private conflictWith(mileage: number): string | undefined {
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
