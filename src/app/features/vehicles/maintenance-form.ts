import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom, forkJoin } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { JobTemplatesApi } from '../../core/api/job-templates-api';
import { loader } from '../../core/api/loader';
import { MaintenanceApi } from '../../core/api/maintenance-api';
import { Maintenance, SetMaintenanceRequest } from '../../core/api/models';
import { Problem } from '../../core/api/problem';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { Formats } from '../../core/i18n/formats';
import { comesBack, Intervals } from '../../core/i18n/intervals';
import { Texts } from '../../core/i18n/texts';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { DayControl } from '../../shared/forms/day-control';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { FormSkeleton } from '../../shared/forms/form-skeleton';
import {
  intervalControls,
  IntervalFields,
  readInterval,
  writeInterval,
} from '../../shared/forms/interval-fields';
import { kilometresRule, readKilometres, tidy, valueOf } from '../../shared/forms/numbers';
import { SaveForm } from '../../shared/forms/save-form';
import { notInFuture, required } from '../../shared/forms/validators';
import { Message } from '../../shared/message/message';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { formatPlate } from '../../shared/plate/format-plate';
import { Plate } from '../../shared/plate/plate';

/** What someone has come for. Each page asks only for its part. */
type MaintenanceChange = 'add' | 'interval' | 'done';

const HEADINGS = {
  add: 'maintenance.addTitle',
  interval: 'maintenance.intervalTitle',
  done: 'maintenance.doneTitle',
} as const;

const GONE: Problem = { code: 'MAINTENANCE_NOT_FOUND', fieldErrors: [] };

/**
 * Gives a vehicle its own interval for some work, notes that another shop has done it, or adds work that this shop has
 * never done. The API takes all of it at once and clears what is left out, so the other part goes along as it is.
 */
@Component({
  selector: 'app-maintenance-form',
  imports: [
    DayControl,
    Field,
    FieldControl,
    FormActions,
    FormSkeleton,
    IntervalFields,
    Message,
    Page,
    Plate,
    ProblemMessage,
    ReactiveFormsModule,
    SaveForm,
  ],
  templateUrl: './maintenance-form.html',
  styleUrl: './maintenance-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MaintenanceForm {
  /** The vehicle. */
  readonly id = input.required<string>();
  /** Left out where the work is chosen here. */
  readonly jobTemplateId = input<string>();
  /** From the route. */
  readonly change = input.required<MaintenanceChange>();

  protected readonly formats = inject(Formats);
  protected readonly t = inject(Texts).t;
  private readonly intervals = inject(Intervals);
  private readonly maintenanceApi = inject(MaintenanceApi);
  private readonly templatesApi = inject(JobTemplatesApi);
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly heading = computed(() => this.t(HEADINGS[this.change()]));
  protected readonly jobMessages: FieldMessages = { REQUIRED: 'maintenance.jobMissing' };
  protected readonly dayMessages: FieldMessages = {
    INVALID_FORMAT: 'workForm.dateFormat',
    OUT_OF_RANGE: 'workForm.dateRange',
  };
  protected readonly mileageMessages: FieldMessages = {
    REQUIRED: 'maintenance.mileageMissing',
    INVALID_FORMAT: 'workForm.mileageFormat',
    OUT_OF_RANGE: 'workForm.mileageRange',
  };

  private readonly interval = intervalControls();
  protected readonly form = inject(NonNullableFormBuilder).group({
    jobTemplateId: ['', required],
    doneOn: ['', [required, notInFuture(() => this.formats.today())]],
    doneKm: ['', kilometresRule],
    ...this.interval,
  });

  protected readonly data = loader(this.id, (id) =>
    forkJoin({
      vehicle: this.vehiclesApi.get(id),
      plan: this.maintenanceApi.list(id),
      templates: this.templatesApi.all(),
    }),
  );
  protected readonly vehicle = computed(() => this.data.data()?.vehicle);
  /** What the vehicle has by now. */
  protected readonly item = computed(() =>
    this.data.data()?.plan.items.find(({ jobTemplate }) => jobTemplate.id === this.jobTemplateId()),
  );
  /** Someone else has stopped it, or deleted the usual job. */
  protected readonly problem = computed(() => {
    const isGone =
      this.change() !== 'add' && this.data.data() !== undefined && this.item() === undefined;
    return this.data.problem() ?? (isGone ? GONE : undefined);
  });
  /** What comes back and is not there yet. */
  protected readonly choices = computed(() => {
    const { plan, templates } = this.data.data() ?? {};
    const known = plan?.items.map(({ jobTemplate }) => jobTemplate.id) ?? [];
    return (templates?.items ?? []).filter(
      ({ id, maintenance }) => comesBack(maintenance) && !known.includes(id),
    );
  });
  private readonly chosen = toSignal(this.form.controls.jobTemplateId.valueChanges, {
    initialValue: '',
  });
  private readonly template = computed(() => {
    const id = this.jobTemplateId() ?? this.chosen();
    return this.data.data()?.templates.items.find((template) => template.id === id);
  });
  /** What counts while the fields are empty. */
  protected readonly ofTemplate = computed(() => {
    const interval = this.intervals.describe(this.template()?.maintenance);
    return interval === undefined ? undefined : this.t('maintenance.ofTemplate', { interval });
  });
  /** Also where nobody has said it any more, because the usual job has lost its own. */
  protected readonly asksInterval = computed(
    () =>
      this.change() !== 'done' ||
      (this.item()?.ownInterval === false && !comesBack(this.template()?.maintenance)),
  );
  private readonly typedKm = toSignal(this.interval.intervalKm.valueChanges, { initialValue: '' });
  private readonly typedMonths = toSignal(this.interval.intervalMonths.valueChanges, {
    initialValue: '',
  });
  /** Work that comes back by kilometres alone would never be due without them. */
  protected readonly needsMileage = computed(() => {
    const months = this.typedMonths().trim();
    const isOwn = months !== '' || this.typedKm().trim() !== '';
    const { intervalKm, intervalMonths } = this.template()?.maintenance ?? {};
    return isOwn ? months === '' : intervalKm !== undefined && intervalMonths === undefined;
  });
  protected readonly subject = computed(() => {
    const { brand = '', model = '' } = this.vehicle() ?? {};
    return this.item()?.jobTemplate.name ?? `${brand} ${model}`;
  });
  protected readonly last = computed(() => {
    const item = this.item();
    if (item?.lastDoneOn === undefined) {
      return undefined;
    }
    const day = this.formats.day(item.lastDoneOn);
    return item.lastDoneKm === undefined
      ? this.t('maintenance.lastOn', { day })
      : this.t('maintenance.last', { day, mileage: this.formats.kilometres(item.lastDoneKm) });
  });

  protected readonly back = computed(() => ({
    address: `/vehicles/${this.id()}`,
    name: this.t('vehicle.title'),
  }));

  constructor() {
    inject(UnsavedChanges).watch(this.form);
    this.form.controls.doneKm.addValidators((control: AbstractControl<string>) =>
      this.needsMileage() ? required(control) : null,
    );
    effect(() => {
      const item = this.item();
      const isLoaded = this.data.data() !== undefined;
      const change = this.change();
      untracked(() => {
        if (isLoaded) {
          this.form.reset({
            jobTemplateId: this.jobTemplateId() ?? '',
            ...writeInterval(item?.ownInterval === true ? item : {}, this.formats),
          });
          this.askOnlyFor(change);
        }
      });
    });
  }

  protected readonly save: Work = async (stillOpen) => {
    const { jobTemplateId, ...typed } = this.form.getRawValue();
    const vehicle = this.vehicle();
    const item = this.item();
    if (vehicle === undefined) {
      return;
    }
    const doneKm = typed.doneKm.trim() === '' ? undefined : valueOf(readKilometres(typed.doneKm));
    const { jobTemplate } = await firstValueFrom(
      this.maintenanceApi.set(vehicle.id, jobTemplateId, {
        ...readInterval(typed),
        ...(this.change() === 'interval' ? doneElsewhere(item) : { doneOn: typed.doneOn, doneKm }),
        version: item?.version,
      }),
    );
    this.form.markAsPristine();
    if (stillOpen()) {
      await this.visits.returnTo(this.back().address, { replaceUrl: true });
    }
    const plate = formatPlate(vehicle.licensePlate);
    await this.overlays.notify(this.t('maintenance.saved', { name: jobTemplate.name, plate }));
  };

  protected mileageTyped(): void {
    const { doneKm } = this.form.controls;
    tidy(doneKm, readKilometres(doneKm.value), (value) => this.formats.whole(value));
  }

  /** A field that is not shown has nothing to correct. Its value is still sent. */
  private askOnlyFor(change: MaintenanceChange): void {
    const { doneOn, doneKm } = this.form.controls;
    for (const control of [doneOn, doneKm]) {
      if (change === 'interval') {
        control.disable();
      } else {
        control.enable();
      }
    }
  }
}

/** Left out, what another shop has done would be forgotten. */
function doneElsewhere(item: Maintenance | undefined): SetMaintenanceRequest {
  return item === undefined || item.lastServiceRecordId !== undefined
    ? {}
    : { doneOn: item.lastDoneOn, doneKm: item.lastDoneKm };
}
