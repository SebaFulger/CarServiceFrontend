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
import { RouterLink } from '@angular/router';
import { AppointmentsApi } from '../../core/api/appointments-api';
import { Work } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import {
  CreateServiceRecordRequest,
  ServiceRecord,
  ServiceRecordStatus,
  UpdateServiceRecordRequest,
  VehicleSummary,
} from '../../core/api/models';
import { toProblem } from '../../core/api/problem';
import { Repeatable } from '../../core/api/request-key';
import { ServiceRecordsApi } from '../../core/api/service-records-api';
import { UsersApi } from '../../core/api/users-api';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { STATUS_TEXTS } from '../../core/i18n/work-texts';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Viewport } from '../../core/layout/viewport';
import { Visits } from '../../core/layout/visits';
import { WaysBack } from '../../core/layout/ways-back';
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
  reason,
  required,
  toOptionalLine,
} from '../../shared/forms/validators';
import { Message } from '../../shared/message/message';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';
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
import { LineEditor } from '../../shared/work-lines/line-editor';
import { VehiclePicker } from '../../shared/vehicle-picker/vehicle-picker';
import { WorkLines } from '../../shared/work-lines/work-lines';
import { MileageCheck } from './mileage-check';
import { TemplatePicker } from './template-picker';
import { WaitingWork } from '../../shared/waiting/waiting-work';
import { goingOn, JobDraft } from './job-draft';
import { KeptJobText } from '../../shared/kept-job/kept-job-text';
import { UsualJob } from './usual-job';
import { WorkDone } from './work-done';
import { Ticks, WorkTypes } from './work-types';

/** Older than any work a shop still keeps. An earlier date is a slip while typing the year. */
const FIRST_DAY = '1950-01-01';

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
    KeptJobText,
    Message,
    Notice,
    Page,
    Plate,
    ProblemMessage,
    ReactiveFormsModule,
    RouterLink,
    SaveForm,
    Segmented,
    TemplatePicker,
    VehiclePicker,
    WorkDone,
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
  /** The appointment that this work was planned as. */
  readonly appointmentId = input<string>();

  protected readonly session = inject(Session);
  protected readonly formats = inject(Formats);
  protected readonly t = inject(Texts).t;
  private readonly appointmentsApi = inject(AppointmentsApi);
  private readonly recordsApi = inject(ServiceRecordsApi);
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly usersApi = inject(UsersApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);
  private readonly waysBack = inject(WaysBack);
  private readonly waitingWork = inject(WaitingWork);
  private readonly problemTexts = inject(ProblemTexts);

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
    mileageOverrideReason: ['', reason],
    mechanicId: ['', required],
    status: this.builder.control<ServiceRecordStatus>('DONE'),
    description: ['', [required, maxTextLength(4000)]],
    warrantyNote: ['', maxLength(200)],
    jobTemplateIds: this.builder.control<Ticks>({}),
    lines: this.lines.array,
    // No field, but a phone that stops the app has to write it down with the rest.
    appointmentId: '',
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

  /** Why the server did not take this work when the phone sent it. */
  protected readonly refused = computed(() => {
    const id = this.id();
    return id === undefined ? undefined : this.waitingWork.of(id)?.problem;
  });
  /** The mileage speaks for itself, next to its field. */
  protected readonly reason = computed(() => {
    const problem = this.refused();
    return problem === undefined || problem.code === 'MILEAGE_CONFLICT'
      ? undefined
      : this.problemTexts.describe(problem);
  });
  /** What waits on the phone has no total yet. */
  protected readonly addedUp = computed(() => {
    const record = this.record.data();
    return record !== undefined && this.waitingWork.of(record.id) === undefined
      ? record
      : undefined;
  });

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
    const current =
      this.record.data()?.mechanic ?? this.appointment.data()?.mechanic ?? this.session.user();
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
    return (
      this.waysBack.toOverview() ??
      (vehicleId === undefined
        ? { address: this.visits.lastAddressOf('/service-records'), name: this.t('work.title') }
        : { address: `/vehicles/${vehicleId}`, name: this.t('vehicle.title') })
    );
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

  protected readonly mileage = new MileageCheck(
    computed(() => this.car()?.id),
    this.typedDay,
    this.record.data,
  );
  private readonly fromAppointment = toSignal(this.form.controls.appointmentId.valueChanges, {
    initialValue: '',
  });
  /** Says what there is to do. Without it, as without a signal, the work can be written down all the same. */
  private readonly appointment = loader(
    () => this.fromAppointment() || undefined,
    (id) => this.appointmentsApi.get(id),
  );
  protected readonly plan = computed(() => {
    const appointment = this.appointment.data();
    return (
      appointment && {
        text: this.t('workForm.fromAppointment', {
          day: this.formats.longDay(appointment.day),
          time: appointment.startTime,
        }),
        toDo: appointment.notes && this.t('workForm.toDo', { notes: appointment.notes }),
      }
    );
  });
  private readonly typedMileage = toSignal(this.form.controls.mileageKm.valueChanges, {
    initialValue: '',
  });
  protected readonly types = new WorkTypes(this.form.controls.jobTemplateIds, {
    record: this.record.data,
    vehicleId: computed(() => this.car()?.id),
    day: this.typedDay,
    mileage: this.typedMileage,
    isDone: computed(() => this.status() === 'DONE' || this.status() === 'INVOICED'),
  });
  protected readonly usualJob = new UsualJob(this.form, this.lines, this.types);
  /** What the form was filled in from, and not what the server may have by now. */
  private shown?: ServiceRecord;
  private readonly draft = new JobDraft(this.form, this.lines, () => {
    const id = this.id();
    const vehicleId = this.vehicleId();
    return {
      car: this.form.controls.vehicle.value,
      record: this.shown,
      address:
        id !== undefined
          ? `/service-records/${id}/edit`
          : vehicleId === undefined
            ? '/service-records/new'
            : `/vehicles/${vehicleId}/service-records/new`,
    };
  });

  /** What was typed before the phone stopped the app, if this form cannot take it over any more. */
  protected readonly stranded = computed(() =>
    this.locked() || this.subject().problem() !== undefined ? this.draft.left() : undefined,
  );

  private readonly creation = new Repeatable<CreateServiceRecordRequest>();
  private readonly correction = new Repeatable<UpdateServiceRecordRequest>();

  constructor() {
    inject(UnsavedChanges).watch(this.form);
    this.form.controls.mileageOverrideReason.addValidators((control: AbstractControl<string>) =>
      this.mileage.reasonRequired() ? required(control) : null,
    );
    effect(() => {
      const record = this.record.data();
      const vehicle = this.vehicle.data() ?? null;
      // Nothing else may fill the form again: a renewed session, for one, would undo what was typed.
      untracked(() => {
        const kept = this.ready() && !this.locked() ? this.draft.take() : undefined;
        if (record !== undefined) {
          this.shown = kept === undefined ? record : goingOn(record, kept);
          this.fill(this.shown);
        } else if (kept?.record !== undefined) {
          // It was about a new job that is given up by now.
          this.fill(kept.record);
          this.form.controls.appointmentId.setValue(kept.appointmentId ?? '');
          // Whoever has done it stays, whoever it was planned for.
          this.form.controls.mechanicId.markAsDirty();
        } else if (this.id() === undefined) {
          this.start(vehicle);
        }
        if (kept !== undefined) {
          this.draft.putBack(kept);
          if (record === undefined && kept.record !== undefined) {
            this.types.tickAll(kept.record);
          }
          this.mileage.settle(this.form.controls.mileageKm.value);
          const appointmentId = this.appointmentId();
          if (appointmentId !== undefined) {
            // What was left was typed for the same car, but without this appointment or for another one.
            this.form.controls.appointmentId.setValue(appointmentId);
          }
        }
      });
    });
    effect(() => {
      const { mechanic, vehicle } = this.appointment.data() ?? {};
      const { controls } = this.form;
      // An owner often begins what a colleague will do. What somebody has chosen by now stays.
      if (mechanic !== undefined && this.session.isOwner() && controls.mechanicId.pristine) {
        controls.mechanicId.setValue(mechanic.id);
      }
      if (vehicle !== undefined && controls.vehicle.value === null) {
        controls.vehicle.setValue(vehicle);
      }
    });
  }

  protected readonly save: Work = async (stillOpen) => {
    const { vehicle, appointmentId, ...typed } = this.form.getRawValue();
    this.mileage.settle(typed.mileageKm);
    const work = {
      mechanicId: typed.mechanicId,
      serviceDate: typed.serviceDate,
      mileageKm: valueOf(readKilometres(typed.mileageKm)),
      description: typed.description.trim(),
      status: typed.status,
      warrantyNote: toOptionalLine(typed.warrantyNote),
      jobTemplateIds: this.types.read(),
      lines: this.lines.read((price) => valueOf(readAmount(price, this.formats.groupMark()))),
      // Whoever may not give a reason is refused with one.
      mileageOverrideReason: this.mileage.reasonOffered()
        ? toOptionalLine(typed.mileageOverrideReason)
        : undefined,
    };
    const { shown } = this;
    let saved: ServiceRecord;
    try {
      saved = await this.draft.whileSaving(() =>
        shown === undefined
          ? this.creation.send(
              {
                ...work,
                vehicleId: vehicle?.id ?? '',
                appointmentId: appointmentId || undefined,
              },
              (body, key) => this.recordsApi.create(body, key),
            )
          : this.correction.send({ ...work, version: shown.version }, (body, key) =>
              this.recordsApi.update(shown, body, key),
            ),
      );
    } catch (error) {
      if (toProblem(error).code === 'MILEAGE_CONFLICT') {
        this.mileage.refuse(typed.mileageKm);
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
      const waits = this.waitingWork.of(saved.id) !== undefined;
      await this.overlays.notify(
        waits ? this.t('outbox.newWaits') : this.t('workForm.saved', { plate }),
      );
    }
  };

  protected choose(status: ServiceRecordStatus): void {
    this.form.controls.status.setValue(status);
    this.form.controls.status.markAsDirty();
  }

  protected mileageTyped(): void {
    const { mileageKm } = this.form.controls;
    tidy(mileageKm, readKilometres(mileageKm.value), (value) => this.formats.whole(value));
    this.mileage.settle(mileageKm.value);
  }

  private start(vehicle: VehicleSummary | null): void {
    this.form.reset({
      vehicle,
      serviceDate: this.formats.today(),
      mechanicId: this.session.user()?.id,
      // What was planned begins now. Without a plan people write it down when it is done.
      status: this.appointmentId() === undefined ? 'DONE' : 'IN_PROGRESS',
      appointmentId: this.appointmentId(),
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
    this.mileage.settle(this.form.controls.mileageKm.value);
    this.usualJob.forget();
    if (this.refused()?.code === 'MILEAGE_CONFLICT') {
      this.mileage.refuse(this.form.controls.mileageKm.value);
      this.form.controls.mileageOverrideReason.updateValueAndValidity();
    }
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
