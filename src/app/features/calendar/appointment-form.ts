import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { distinctUntilChanged, firstValueFrom, map, merge } from 'rxjs';
import { AppointmentsApi } from '../../core/api/appointments-api';
import { Work } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import {
  Appointment,
  AppointmentStatus,
  CreateAppointmentRequest,
  MechanicSummary,
  VehicleSummary,
} from '../../core/api/models';
import { toProblem } from '../../core/api/problem';
import { Repeatable } from '../../core/api/request-key';
import { ShopApi } from '../../core/api/shop-api';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { OFFLINE_COPY } from '../../core/device/offline-copy';
import { addMonths, LAST_MINUTE, minutesOf, readDay, readTime, timeAt } from '../../core/i18n/days';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Viewport } from '../../core/layout/viewport';
import { Visits } from '../../core/layout/visits';
import { WaysBack } from '../../core/layout/ways-back';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { closureOn, covers, openingOn } from '../../shared/appointments/open-days';
import { DayControl } from '../../shared/forms/day-control';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { FormSkeleton } from '../../shared/forms/form-skeleton';
import { SaveForm } from '../../shared/forms/save-form';
import { TimeControl } from '../../shared/forms/time-control';
import {
  maxLength,
  maxTextLength,
  phone,
  required,
  toLine,
  toOptionalLine,
} from '../../shared/forms/validators';
import { Message } from '../../shared/message/message';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { VehiclePicker } from '../../shared/vehicle-picker/vehicle-picker';
import { MechanicDay } from './mechanic-day';

const HOUR = 60;
/** The API takes nothing that is further ahead. */
const MONTHS_AHEAD = 24;

/**
 * Books an appointment, or changes one. Whoever is on the phone with a customer often knows neither the car nor who will
 * look after it, so both can wait. Below the time stands what the chosen mechanic has on that day, but only the server
 * knows for sure whether the hour is still free.
 */
@Component({
  selector: 'app-appointment-form',
  imports: [
    DayControl,
    Field,
    FieldControl,
    FormActions,
    FormSkeleton,
    MechanicDay,
    Message,
    Notice,
    Page,
    ProblemMessage,
    ReactiveFormsModule,
    SaveForm,
    TimeControl,
    VehiclePicker,
  ],
  templateUrl: './appointment-form.html',
  styleUrl: './appointment-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppointmentForm {
  /** Left out for a new one. */
  readonly id = input<string>();
  // From the address, for a new one.
  readonly vehicleId = input<string>();
  readonly day = input<string>();
  readonly startTime = input<string>();
  readonly mechanicId = input<string>();

  protected readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);
  private readonly session = inject(Session);
  private readonly appointmentsApi = inject(AppointmentsApi);
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly shopApi = inject(ShopApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);
  private readonly waysBack = inject(WaysBack);
  private readonly injector = inject(Injector);
  private readonly nameField = viewChild<ElementRef<HTMLInputElement>>('contactName');
  private readonly picker = viewChild(VehiclePicker);

  /** On a phone the few fields follow each other. Only screen readers still get the headings. */
  protected readonly wide = inject(Viewport).wide;

  protected readonly vehicleMessages: FieldMessages = { REQUIRED: 'workForm.vehicleMissing' };
  protected readonly phoneMessages: FieldMessages = { INVALID_FORMAT: 'field.phone' };
  protected readonly dayMessages: FieldMessages = {
    INVALID_FORMAT: 'workForm.dateFormat',
    OUT_OF_RANGE: 'appointmentForm.dayRange',
  };

  private readonly builder = inject(NonNullableFormBuilder);
  protected readonly form = this.builder.group({
    vehicle: [null as VehicleSummary | null, chosen],
    contactName: ['', [required, maxLength(120)]],
    contactPhone: ['', phone],
    day: ['', [required, (control: AbstractControl<string>) => this.dayRule(control)]],
    startTime: ['', required],
    endTime: ['', [required, (control: AbstractControl<string>) => this.endRule(control)]],
    mechanicId: '',
    notes: ['', maxTextLength(500)],
    isConfirmed: true,
  });
  /** Whether the car is known. If not, a name has to do. */
  protected readonly knowsVehicle = signal(true);
  /** How long it takes. The end moves along with the start. */
  private length = HOUR;

  protected readonly appointment = loader(this.id, (id) => this.appointmentsApi.get(id));
  protected readonly vehicle = loader(this.vehicleId, (id) => this.vehiclesApi.get(id));
  /** What this page cannot do without: the appointment to change, or the car it was opened from. */
  protected readonly subject = computed(() =>
    this.id() === undefined ? this.vehicle : this.appointment,
  );
  protected readonly ready = computed(
    () =>
      this.subject().data() !== undefined ||
      (this.id() === undefined && this.vehicleId() === undefined),
  );
  /** Only these two are a question of having asked the customer. The others are set on the page of the appointment. */
  protected readonly asksConfirmation = computed(() => {
    const status = this.appointment.data()?.status;
    return status === undefined || status === 'REQUESTED' || status === 'CONFIRMED';
  });

  private readonly typed = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  protected readonly typedDay = computed(() => readDay(this.typed().day));
  /** The browser writes dates its own way, so the day is repeated in words. */
  protected readonly dayInWords = computed(() => {
    const day = this.typedDay();
    return day === undefined ? undefined : this.formats.longDay(day);
  });
  private readonly askedDay = computed(() => {
    const day = this.typedDay();
    // While a year is being typed the day is complete, but in the year 2, 20 or 202.
    const isMeant =
      day !== undefined && (day >= this.formats.today() || day === this.appointment.data()?.day);
    return isMeant ? day : undefined;
  });
  /** The same day stays while it is loaded again. The page would jump otherwise, and lose the field with the mistake. */
  protected readonly calendar = loader(
    this.askedDay,
    (day) =>
      this.appointmentsApi
        .calendar({ from: day, to: day })
        .pipe(map((calendar) => ({ ...calendar, day }))),
    ({ day }) => day === this.askedDay(),
  );
  protected readonly settings = loader(
    () => 'settings',
    () => this.shopApi.settings(),
  );
  private readonly copy = inject(OFFLINE_COPY);
  /** Only the server knows whether an hour is free, so nothing can be booked. */
  protected readonly signalMissing = computed(() => this.copy?.asOf() !== undefined);
  protected readonly needsSignal = computed(() =>
    this.t(this.id() === undefined ? 'appointmentForm.needsSignal' : 'appointment.needsSignal'),
  );
  /** What somebody has typed already stays on the screen. */
  protected readonly isBegun = computed(() => {
    this.typed();
    return this.form.dirty;
  });
  /** The team as it came with the last day, and in any case whoever is chosen at first. A phone does not know all of it. */
  protected readonly mechanics = linkedSignal<MechanicSummary[] | undefined, MechanicSummary[]>({
    source: () => (this.calendar.withoutSignal() ? undefined : this.calendar.data()?.mechanics),
    computation: (team, before) => {
      const people = team ?? before?.value ?? [];
      const { user } = this.session;
      const first = this.appointment.data()?.mechanic ?? (this.isMechanic() ? user() : undefined);
      return first === undefined || people.some(({ id }) => id === first.id)
        ? people
        : [{ id: first.id, fullName: first.fullName }, ...people];
    },
  });
  protected readonly mechanic = computed(() =>
    this.mechanics().find(({ id }) => id === this.typed().mechanicId),
  );
  /** A warning and no refusal, because people stay late. */
  protected readonly isClosed = computed(() => {
    const day = this.typedDay();
    const hours = this.settings.data()?.openingHours;
    const { startTime = '', endTime = '' } = this.typed();
    if (day === undefined || hours === undefined || startTime === '' || endTime === '') {
      return false;
    }
    const opening = openingOn(day, hours);
    const calendar = this.calendar.data();
    return (
      opening === undefined ||
      startTime < opening.opens ||
      endTime > opening.closes ||
      (calendar !== undefined && closureOn(day, calendar) !== undefined)
    );
  });

  protected readonly startMessages = computed((): FieldMessages => {
    const day = this.typedDay();
    const isOff = this.calendar
      .data()
      ?.timeOff.some(
        (off) =>
          day !== undefined && off.mechanic?.id === this.typed().mechanicId && covers(off, day),
      );
    return {
      INVALID_FORMAT: 'appointmentForm.timeFormat',
      OUT_OF_RANGE: 'appointmentForm.noSuchTime',
      TAKEN: isOff ? 'appointmentForm.isOff' : 'appointmentForm.busy',
    };
  });
  protected readonly endMessages = computed((): FieldMessages => {
    const { startTime = '', endTime = '' } = this.typed();
    return {
      INVALID_FORMAT: 'appointmentForm.timeFormat',
      OUT_OF_RANGE: endTime > startTime ? 'appointmentForm.noSuchTime' : 'appointmentForm.order',
    };
  });
  protected readonly messageParams = computed(() => ({ name: this.mechanic()?.fullName ?? '' }));

  protected readonly back = computed(() => {
    const id = this.id();
    const vehicleId = this.vehicleId();
    if (id !== undefined) {
      return { address: `/appointments/${id}`, name: this.t('appointment.title') };
    }
    return (
      this.waysBack.toOverview() ??
      (vehicleId === undefined
        ? { address: this.visits.lastAddressOf('/calendar'), name: this.t('calendar.title') }
        : { address: `/vehicles/${vehicleId}`, name: this.t('vehicle.title') })
    );
  });

  private readonly creation = new Repeatable<CreateAppointmentRequest>();

  constructor() {
    inject(UnsavedChanges).watch(this.form);
    const { startTime, endTime, day, mechanicId, isConfirmed } = this.form.controls;
    startTime.valueChanges.pipe(distinctUntilChanged(), takeUntilDestroyed()).subscribe((start) => {
      if (start === '') {
        endTime.updateValueAndValidity();
      } else {
        endTime.setValue(timeAt(Math.min(minutesOf(start) + this.length, LAST_MINUTE)));
      }
    });
    // With another day or colleague the hour may be free. What the server said was about the ones before.
    merge(day.valueChanges, endTime.valueChanges, mechanicId.valueChanges, isConfirmed.valueChanges)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (startTime.hasError('TAKEN') || startTime.hasError('OUT_OF_RANGE')) {
          startTime.updateValueAndValidity();
        }
      });
    effect(() => {
      const appointment = this.appointment.data();
      const vehicle = this.vehicle.data() ?? null;
      // Nothing else may fill the form again: a renewed session, for one, would undo what was typed.
      untracked(() => {
        if (appointment !== undefined) {
          this.fill(appointment);
        } else if (this.id() === undefined) {
          this.start(vehicle);
        }
      });
    });
  }

  protected readonly save: Work = async (stillOpen) => {
    const typed = this.form.getRawValue();
    const before = this.appointment.data();
    const appointment = {
      day: typed.day,
      startTime: typed.startTime,
      endTime: typed.endTime,
      status: this.statusAfter(before, typed.isConfirmed),
      mechanicId: typed.mechanicId || undefined,
      ...(this.knowsVehicle()
        ? { vehicleId: typed.vehicle?.id }
        : {
            contactName: toLine(typed.contactName),
            contactPhone: toOptionalLine(typed.contactPhone),
          }),
      notes: typed.notes.trim() || undefined,
    };
    let saved: Appointment;
    try {
      saved =
        before === undefined
          ? await this.creation.send(appointment, (body, key) =>
              this.appointmentsApi.create(body, key),
            )
          : await firstValueFrom(
              this.appointmentsApi.update(before.id, { ...appointment, version: before.version }),
            );
    } catch (error) {
      if (toProblem(error).code === 'MECHANIC_BUSY') {
        // Somebody was faster. The day shows with what.
        this.calendar.reload();
      }
      throw error;
    }
    this.form.markAsPristine();
    if (stillOpen()) {
      await this.visits.returnTo(`/appointments/${saved.id}`, { replaceUrl: true });
    } else {
      // Those who stay see it on the page of the appointment.
      await this.overlays.notify(this.t('appointmentForm.saved'));
    }
  };

  /** The person has chosen the end, so from now on it takes that long. */
  protected endTyped(): void {
    const { startTime, endTime } = this.form.getRawValue();
    if (startTime !== '' && endTime > startTime) {
      this.length = minutesOf(endTime) - minutesOf(startTime);
    }
  }

  protected switchTo(knowsVehicle: boolean): void {
    this.ask(knowsVehicle);
    this.form.markAsDirty();
    // The button that was pressed goes with its field.
    afterNextRender(
      () => {
        this.nameField()?.nativeElement.focus();
        this.picker()?.focus();
      },
      { injector: this.injector },
    );
  }

  /** What is not shown must not stop the form, so it is switched off. */
  private ask(knowsVehicle: boolean): void {
    const { vehicle, contactName, contactPhone } = this.form.controls;
    this.knowsVehicle.set(knowsVehicle);
    for (const control of [vehicle, contactName, contactPhone]) {
      if ((control === vehicle) === knowsVehicle) {
        control.enable();
      } else {
        control.disable();
      }
    }
  }

  private start(vehicle: VehicleSummary | null): void {
    this.length = HOUR;
    const startTime = readTime(this.startTime()) ?? '';
    this.form.reset({
      vehicle,
      day: readDay(this.day()) ?? this.formats.today(),
      startTime,
      endTime: startTime && timeAt(Math.min(minutesOf(startTime) + HOUR, LAST_MINUTE)),
      mechanicId: this.mechanicId() ?? (this.isMechanic() ? this.session.user()?.id : ''),
    });
    this.ask(true);
  }

  private fill({ vehicle, mechanic, status, ...appointment }: Appointment): void {
    const { startTime, endTime } = appointment;
    this.length = minutesOf(endTime) - minutesOf(startTime);
    this.form.reset({
      vehicle: vehicle ?? null,
      contactName: appointment.contactName,
      contactPhone: appointment.contactPhone,
      day: appointment.day,
      startTime,
      endTime,
      mechanicId: mechanic?.id,
      notes: appointment.notes,
      isConfirmed: status !== 'REQUESTED',
    });
    this.ask(vehicle !== undefined);
  }

  private isMechanic(): boolean {
    return !this.session.isOwner();
  }

  private statusAfter(before: Appointment | undefined, isConfirmed: boolean): AppointmentStatus {
    return before !== undefined && !this.asksConfirmation()
      ? before.status
      : isConfirmed
        ? 'CONFIRMED'
        : 'REQUESTED';
  }

  /** The day of an appointment that has passed may stay, to write down how it ended. */
  private dayRule({ value }: AbstractControl<string>) {
    const today = this.formats.today();
    const isAllowed =
      value === '' ||
      value === this.appointment.data()?.day ||
      (value >= today && value <= addMonths(today, MONTHS_AHEAD));
    return isAllowed ? null : { OUT_OF_RANGE: true };
  }

  private endRule({ value, parent }: AbstractControl<string>) {
    const start = parent?.get('startTime')?.value as string | undefined;
    return value !== '' && start !== undefined && value <= start ? { OUT_OF_RANGE: true } : null;
  }
}

function chosen({ value }: AbstractControl<VehicleSummary | null>) {
  return value === null ? { REQUIRED: true } : null;
}
