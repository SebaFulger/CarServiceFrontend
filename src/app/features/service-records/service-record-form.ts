import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import {
  JobTemplate,
  ServiceRecord,
  ServiceRecordStatus,
  VehicleSummary,
} from '../../core/api/models';
import { toProblem } from '../../core/api/problem';
import { ServiceRecordsApi } from '../../core/api/service-records-api';
import { UsersApi } from '../../core/api/users-api';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { STATUS_TEXTS } from '../../core/i18n/work-texts';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Viewport } from '../../core/layout/viewport';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { colleagueOptions } from '../../shared/filters/colleague-options';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { FormSkeleton } from '../../shared/forms/form-skeleton';
import { SaveForm } from '../../shared/forms/save-form';
import {
  maxLength,
  maxTextLength,
  overrideReason,
  required,
  toOptionalLine,
} from '../../shared/forms/validators';
import { Message } from '../../shared/message/message';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { formatPlate } from '../../shared/plate/format-plate';
import { Plate } from '../../shared/plate/plate';
import {
  kilometresRule,
  readAmount,
  readKilometres,
  tidy,
  valueOf,
} from '../../shared/forms/numbers';
import { Segmented } from '../../shared/segmented/segmented';
import { LineEditor, LineForm, MAX_LINES } from '../../shared/work-lines/line-editor';
import { WorkLines } from '../../shared/work-lines/work-lines';
import { MileageCheck } from './mileage-check';
import { TemplatePicker } from './template-picker';
import { VehiclePicker } from './vehicle-picker';

/** Older than any work a shop still keeps. An earlier date is a slip while typing the year. */
const FIRST_DAY = '1950-01-01';

/** What a usual job has added to the form, so that it can be taken out again. */
interface Filled {
  readonly text: string;
  readonly lines: readonly LineForm[];
  readonly before: { readonly description: string; readonly warrantyNote: string };
  readonly after: { readonly description: string; readonly warrantyNote: string };
}

/**
 * Records work, or corrects it. Opened from a car, that car is already chosen. Owners say who did the
 * work. A mechanic's work is always their own, and correcting a colleague's work leaves it with them. Once it
 * is invoiced, only an owner may change it.
 */
@Component({
  selector: 'app-service-record-form',
  imports: [
    Field,
    FieldControl,
    FormActions,
    FormSkeleton,
    Message,
    Page,
    Plate,
    ProblemMessage,
    ReactiveFormsModule,
    RouterLink,
    SaveForm,
    Segmented,
    TemplatePicker,
    VehiclePicker,
    WorkLines,
  ],
  templateUrl: './service-record-form.html',
  styleUrl: './service-record-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServiceRecordForm {
  /** Left out for new work. */
  readonly id = input<string>();
  /** The car this page was opened from. */
  readonly vehicleId = input<string>();

  protected readonly session = inject(Session);
  protected readonly formats = inject(Formats);
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly count = this.texts.count;
  private readonly recordsApi = inject(ServiceRecordsApi);
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly usersApi = inject(UsersApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  /** On a phone the few fields follow each other. Only screen readers still get the headings. */
  protected readonly wide = inject(Viewport).wide;
  protected readonly firstDay = FIRST_DAY;
  protected readonly vehicleMessages: FieldMessages = { REQUIRED: 'workForm.vehicleMissing' };
  protected readonly dateMessages: FieldMessages = {
    INVALID_FORMAT: 'workForm.dateFormat',
    OUT_OF_RANGE: 'workForm.dateRange',
  };
  protected readonly mileageMessages = computed((): FieldMessages => ({
    INVALID_FORMAT: 'workForm.mileageFormat',
    OUT_OF_RANGE: 'workForm.mileageRange',
    OUT_OF_ORDER: this.session.isOwner() ? 'mileage.conflictForOwner' : 'mileage.conflict',
  }));
  protected readonly reasonMessages: FieldMessages = { TOO_SHORT: 'mileage.reasonShort' };

  protected readonly lines = new LineEditor();
  private readonly builder = inject(NonNullableFormBuilder);
  protected readonly form = this.builder.group({
    vehicle: [null as VehicleSummary | null, chosen],
    serviceDate: ['', [required, (control: AbstractControl<string>) => this.dayRule(control)]],
    mileageKm: ['', [required, kilometresRule]],
    mileageOverrideReason: ['', overrideReason],
    mechanicId: ['', required],
    status: this.builder.control<ServiceRecordStatus>('DONE'),
    description: ['', [required, maxTextLength(4000)]],
    warrantyNote: ['', maxLength(200)],
    lines: this.lines.array,
  });
  protected readonly status = toSignal(this.form.controls.status.valueChanges, {
    initialValue: this.form.controls.status.value,
  });
  /** What a mechanic may not set is not offered to them. */
  protected readonly statuses = computed(() =>
    (Object.keys(STATUS_TEXTS) as ServiceRecordStatus[])
      .filter((status) => status !== 'INVOICED' || this.session.isOwner())
      .map((value) => ({ value, text: this.t(STATUS_TEXTS[value]) })),
  );
  protected readonly filled = signal<Filled | undefined>(undefined);
  protected readonly tooMany = signal(false);
  private readonly typedDay = toSignal(this.form.controls.serviceDate.valueChanges, {
    initialValue: '',
  });
  /** The browser writes dates its own way, so the day is repeated in words. */
  protected readonly dayInWords = computed(() => {
    const day = this.typedDay();
    return day === '' ? undefined : this.formats.longDay(day);
  });

  protected readonly record = loader(this.id, (id) => this.recordsApi.get(id));
  protected readonly vehicle = loader(this.vehicleId, (id) => this.vehiclesApi.get(id));
  /** What this page cannot do without: the work to correct, or the car it was opened from. */
  protected readonly subject = computed(() =>
    this.id() === undefined ? this.vehicle : this.record,
  );
  protected readonly ready = computed(
    () =>
      this.subject().data() !== undefined ||
      (this.id() === undefined && this.vehicleId() === undefined),
  );
  /** Once work is recorded it stays with its car. */
  protected readonly fixedVehicle = computed(
    (): VehicleSummary | undefined => this.record.data()?.vehicle ?? this.vehicle.data(),
  );

  /** The server says no to a mechanic, so they do not fill in a form for nothing. */
  protected readonly locked = computed(
    () => this.record.data()?.status === 'INVOICED' && !this.session.isOwner(),
  );

  protected readonly team = loader(
    () => (this.session.isOwner() ? {} : undefined),
    () => this.usersApi.wholeTeam(),
  );
  /** The team, and in any case whoever is chosen at first: that colleague may have left since. */
  protected readonly colleagues = computed(() => {
    const people = colleagueOptions(this.team.data(), this.t);
    const current = this.record.data()?.mechanic ?? this.session.user();
    return current === undefined || people.some(({ id }) => id === current.id)
      ? people
      : [{ id: current.id, name: current.fullName }, ...people];
  });

  protected readonly back = computed(() => {
    const id = this.id();
    const vehicleId = this.vehicleId();
    if (id !== undefined) {
      return { address: `/service-records/${id}`, name: this.t('workSheet.title') };
    }
    return vehicleId === undefined
      ? { address: this.visits.lastAddressOf('/service-records'), name: this.t('work.title') }
      : { address: `/vehicles/${vehicleId}`, name: this.t('vehicle.title') };
  });

  /**
   * New work has no plate or number that would stop a second copy. If the answer got lost, the first one
   * may well have been saved.
   */
  protected readonly answerLost = computed(() =>
    this.id() === undefined ? this.t('workForm.maybeSaved') : undefined,
  );
  /** Its history tells whether the work was saved. */
  protected readonly car = toSignal(this.form.controls.vehicle.valueChanges, {
    initialValue: null,
  });

  private readonly check = new MileageCheck(
    computed(() => this.car()?.id),
    this.typedDay,
    this.record.data,
  );
  /** The mileage once it is typed in full. The first digits of any number are too few kilometres. */
  private readonly settledMileage = signal('');
  /** What the server has refused. Its word counts, and what is said before is only a warning. */
  private readonly refused = signal('');
  private readonly isRefused = computed(
    () => this.refused() !== '' && this.refused() === this.attemptOf(this.settledMileage()),
  );
  /** Why the mileage does not fit, as far as anyone knows. */
  protected readonly conflict = computed(() => {
    const mileage = readKilometres(this.settledMileage());
    const known = 'value' in mileage ? this.check.conflictWith(mileage.value) : undefined;
    return known ?? (this.isRefused() ? this.t('problem.mileageConflict') : undefined);
  });
  /** Says as well what a mechanic can do, until the field itself says it. */
  protected readonly warning = computed(() => {
    const conflict = this.conflict() ?? '';
    return conflict === '' || this.session.isOwner() || this.isRefused()
      ? conflict
      : `${conflict} ${this.t('mileage.conflict')}`;
  });
  protected readonly reasonOffered = computed(
    () => this.session.isOwner() && this.conflict() !== undefined,
  );
  protected readonly reasonRequired = computed(() => this.session.isOwner() && this.isRefused());
  protected readonly knownMileage = computed(() => {
    const known = this.check.known();
    return known === undefined
      ? undefined
      : this.t('mileage.last', { mileage: this.formats.kilometres(known) });
  });

  constructor() {
    inject(UnsavedChanges).watch(this.form);
    this.form.controls.mileageOverrideReason.addValidators((control: AbstractControl<string>) =>
      this.reasonRequired() ? required(control) : null,
    );
    effect(() => {
      const record = this.record.data();
      const vehicle = this.vehicle.data() ?? null;
      // Nothing else may fill the form again: a renewed session, for one, would undo what was typed.
      untracked(() => {
        if (record !== undefined) {
          this.fill(record);
        } else if (this.id() === undefined) {
          this.start(vehicle);
        }
      });
    });
  }

  protected readonly save: Work = async (stillOpen) => {
    const { vehicle, ...typed } = this.form.getRawValue();
    this.settledMileage.set(typed.mileageKm);
    const work = {
      mechanicId: typed.mechanicId,
      serviceDate: typed.serviceDate,
      mileageKm: valueOf(readKilometres(typed.mileageKm)),
      description: typed.description.trim(),
      status: typed.status,
      warrantyNote: toOptionalLine(typed.warrantyNote),
      lines: this.lines.read((price) => valueOf(readAmount(price, this.formats.groupMark()))),
      // Whoever may not give a reason is refused with one.
      mileageOverrideReason: this.reasonOffered()
        ? toOptionalLine(typed.mileageOverrideReason)
        : undefined,
    };
    const record = this.record.data();
    let saved: ServiceRecord;
    try {
      saved = await firstValueFrom(
        record === undefined
          ? this.recordsApi.create({ ...work, vehicleId: vehicle?.id ?? '' })
          : this.recordsApi.update(record.id, { ...work, version: record.version }),
      );
    } catch (error) {
      if (toProblem(error).code === 'MILEAGE_CONFLICT') {
        this.refused.set(this.attemptOf(typed.mileageKm));
        this.form.controls.mileageOverrideReason.updateValueAndValidity();
      }
      throw error;
    }
    this.form.markAsPristine();
    if (stillOpen()) {
      await this.visits.returnTo(`/service-records/${saved.id}`, { replaceUrl: true });
    } else {
      // Those who stay see it on the page of the work.
      const plate = formatPlate(saved.vehicle.licensePlate);
      await this.overlays.notify(this.t('workForm.saved', { plate }));
    }
  };

  protected choose(status: ServiceRecordStatus): void {
    this.form.controls.status.setValue(status);
    this.form.controls.status.markAsDirty();
  }

  protected mileageTyped(): void {
    const { mileageKm } = this.form.controls;
    tidy(mileageKm, readKilometres(mileageKm.value), (value) => this.formats.whole(value));
    this.settledMileage.set(mileageKm.value);
  }

  /** Adds a usual job to what is there already. Nothing that someone has typed is replaced. */
  protected fillIn({ name, description, warrantyNote, lines }: JobTemplate): void {
    const room = this.lines.count() + lines.length <= MAX_LINES;
    this.tooMany.set(!room);
    this.filled.set(undefined);
    if (!room) {
      return;
    }
    const { controls } = this.form;
    const before = {
      description: controls.description.value,
      warrantyNote: controls.warrantyNote.value,
    };
    const after = {
      description: [before.description.trim(), description ?? name].filter(Boolean).join('\n'),
      warrantyNote: before.warrantyNote.trim() || (warrantyNote ?? ''),
    };
    const added = this.lines.append(lines);
    const waiting = added.filter((line) => line.controls.unitPrice.value === '').length;
    this.change(after);
    this.filled.set({
      text: [
        this.t('workForm.filled', { name, lines: this.count('count.lines', lines.length) }),
        ...(waiting === 0
          ? []
          : [this.t('workForm.pricesMissing', { lines: this.count('count.lines', waiting) })]),
      ].join(' '),
      lines: added,
      before,
      after,
    });
  }

  /** What has been changed since stays as it is. */
  protected takeOut({ lines, before, after }: Filled): void {
    const { description, warrantyNote } = this.form.controls;
    this.lines.drop(lines);
    this.change({
      description: description.value === after.description ? before.description : description.value,
      warrantyNote:
        warrantyNote.value === after.warrantyNote ? before.warrantyNote : warrantyNote.value,
    });
    this.filled.set(undefined);
  }

  private change(texts: Filled['after']): void {
    this.form.patchValue(texts);
    this.form.markAsDirty();
  }

  /** The car, the day and the mileage are what the server judges. */
  private attemptOf(mileage: string): string {
    const reading = readKilometres(mileage);
    const value = 'value' in reading ? reading.value : '';
    return [this.car()?.id, this.typedDay(), value].join(' ');
  }

  private start(vehicle: VehicleSummary | null): void {
    this.form.reset({
      vehicle,
      serviceDate: this.formats.today(),
      mechanicId: this.session.user()?.id,
    });
    this.lines.reset([]);
  }

  private fill({ vehicle, mechanic, mileageKm, lines, ...record }: ServiceRecord): void {
    this.form.reset({
      vehicle,
      serviceDate: record.serviceDate,
      mileageKm: this.formats.whole(mileageKm),
      mechanicId: mechanic.id,
      status: record.status,
      description: record.description,
      warrantyNote: record.warrantyNote,
    });
    this.lines.reset(lines);
    this.settledMileage.set(this.form.controls.mileageKm.value);
    this.filled.set(undefined);
  }

  private dayRule({ value }: AbstractControl<string>) {
    if (value === '') {
      return null;
    }
    if (value > this.formats.today()) {
      return { IN_FUTURE: true };
    }
    return value < FIRST_DAY ? { OUT_OF_RANGE: true } : null;
  }
}

function chosen({ value }: AbstractControl<VehicleSummary | null>) {
  return value === null ? { REQUIRED: true } : null;
}
