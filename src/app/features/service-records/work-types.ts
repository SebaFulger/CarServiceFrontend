import { computed, inject, linkedSignal, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { JobTemplatesApi } from '../../core/api/job-templates-api';
import { loader } from '../../core/api/loader';
import { Maintenance, ServiceRecord } from '../../core/api/models';
import { MaintenanceApi } from '../../core/api/maintenance-api';
import { comesBack } from '../../core/i18n/intervals';
import { readKilometres } from '../../shared/forms/numbers';

/** The API takes no more. */
const MOST = 10;

/**
 * What the person has ticked (true) or cleared (false), by the id of the usual job. Only that, and not everything that is
 * ticked: then a tick that a colleague has added meanwhile stays, also when this form goes on after a stop of the app.
 */
export type Ticks = Readonly<Record<string, boolean>>;

export interface WorkType {
  readonly id: string;
  readonly name: string;
}

/** What is known about the job while it is typed. */
interface Job {
  /** As it is saved. Left out for new work. */
  readonly record: Signal<ServiceRecord | undefined>;
  readonly vehicleId: Signal<string | undefined>;
  readonly day: Signal<string>;
  readonly mileage: Signal<string>;
  readonly isDone: Signal<boolean>;
}

/**
 * Which usual jobs some work was, so that the car is reminded of them anew. Create it where `inject` works.
 */
export class WorkTypes {
  private readonly templatesApi = inject(JobTemplatesApi);
  private readonly maintenanceApi = inject(MaintenanceApi);

  private readonly ticks: Signal<Ticks>;

  readonly templates = loader(
    () => 'all',
    () => this.templatesApi.all(),
  );
  /** Without it the list has another order and nothing is asked, for example where there is no signal. */
  private readonly plan = loader(
    computed(() => this.job.vehicleId()),
    (vehicleId) => this.maintenanceApi.list(vehicleId),
  );
  private readonly due = computed(() => this.plan.data()?.items ?? []);
  /** Those for which somebody has said no, for this car. */
  private readonly notDone = linkedSignal<string | undefined, readonly string[]>({
    source: () => this.job.vehicleId(),
    computation: () => [],
  });

  /** Those that come back, the ones of this car first, and whatever else is ticked or was when it was saved. */
  readonly offered = computed((): WorkType[] => {
    const templates = this.templates.data()?.items ?? [];
    const back = templates.filter(({ maintenance }) => comesBack(maintenance)).map(typeOf);
    const ofCar = this.due().map(({ jobTemplate }) => jobTemplate);
    const saved = this.job.record()?.jobTemplates ?? [];
    const ticked = templates.filter(({ id }) => this.isTicked(id)).map(typeOf);
    const all = new Map([...ofCar, ...back, ...saved, ...ticked].map((type) => [type.id, type]));
    // One that is saved on the phone may have no name yet.
    return [...all.values()].filter(({ name }) => name !== '');
  });
  /** There are usual jobs, but nobody has said when any of them comes back. */
  readonly noneComesBack = computed(
    () => (this.templates.data()?.items.length ?? 0) > 0 && this.offered().length === 0,
  );
  private readonly count = computed(() => this.ids(this.ticks()).length);
  readonly full = computed(() => this.count() >= MOST);
  /** Two people have ticked them at once, or a usual job was added to ten that were ticked. */
  readonly tooMany = computed(() => this.count() > MOST);

  /** What this car was due for by now, and nobody has ticked. It is asked once. */
  readonly missing = computed((): Maintenance | undefined => {
    if (!this.job.isDone()) {
      return undefined;
    }
    return this.due().find(
      (item) =>
        this.isReached(item) &&
        !this.isTicked(item.jobTemplate.id) &&
        !this.notDone().includes(item.jobTemplate.id),
    );
  });

  constructor(
    private readonly control: FormControl<Ticks>,
    private readonly job: Job,
  ) {
    this.ticks = toSignal(control.valueChanges, { initialValue: control.value });
    control.addValidators(({ value }: { value: Ticks }) =>
      this.ids(value).length > MOST ? { TOO_LONG: true } : null,
    );
  }

  isTicked(id: string): boolean {
    return this.ids(this.ticks()).includes(id);
  }

  tick(id: string, isDone = true): void {
    this.control.setValue({ ...this.control.value, [id]: isDone });
    this.control.markAsDirty();
  }

  /** Those of a job that is made anew, except for what the person has cleared since. */
  tickAll({ jobTemplates = [] }: Partial<ServiceRecord>): void {
    for (const { id } of jobTemplates.filter(({ id }) => !(id in this.control.value))) {
      this.tick(id);
    }
  }

  /** Nobody has done it, and that is not asked again. */
  leaveOut(id: string): void {
    this.notDone.update((ids) => [...ids, id]);
  }

  /** What is sent. Nothing if nobody knows what was ticked before, so that it stays. */
  read(): string[] | undefined {
    const ids = this.ids(this.control.value);
    const isUnknown = this.job.record() !== undefined && this.saved() === undefined;
    return isUnknown && ids.length === 0 ? undefined : ids;
  }

  isReachedByMileage({ nextDueKm }: Maintenance): boolean {
    const mileage = readKilometres(this.job.mileage());
    return nextDueKm !== undefined && 'value' in mileage && mileage.value >= nextDueKm;
  }

  /** Whichever is reached first. A day that is only estimated is not enough to ask. */
  private isReached(item: Maintenance): boolean {
    const { nextDueOn } = item;
    return (
      this.isReachedByMileage(item) || (nextDueOn !== undefined && nextDueOn <= this.job.day())
    );
  }

  private ids(ticks: Ticks): string[] {
    const saved = this.saved() ?? [];
    const added = Object.keys(ticks).filter((id) => ticks[id] && !saved.includes(id));
    return [...saved.filter((id) => !(id in ticks) || ticks[id]), ...added];
  }

  /** Nothing if the job is from before there were types. */
  private saved(): string[] | undefined {
    const record: Partial<ServiceRecord> | undefined = this.job.record();
    return record?.jobTemplates?.map(({ id }) => id);
  }
}

function typeOf({ id, name }: WorkType): WorkType {
  return { id, name };
}
