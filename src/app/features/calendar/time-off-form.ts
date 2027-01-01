import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  OnInit,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { distinctUntilChanged, merge } from 'rxjs';
import { AppointmentsApi } from '../../core/api/appointments-api';
import { Work } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { CreateTimeOffRequest, MechanicSummary } from '../../core/api/models';
import { toProblem } from '../../core/api/problem';
import { Repeatable } from '../../core/api/request-key';
import { OFFLINE_COPY } from '../../core/device/offline-copy';
import { addDays, daysBetween, readDay } from '../../core/i18n/days';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { DayControl } from '../../shared/forms/day-control';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { SaveForm } from '../../shared/forms/save-form';
import { maxTextLength, required } from '../../shared/forms/validators';
import { Message } from '../../shared/message/message';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { AppointmentSubject } from '../../shared/appointments/appointment-subject';

/** The choice for everyone at once. */
const SHOP = 'shop';
/** The API takes no more at once. */
const LONGEST = 60;

/** Notes that a colleague is away or the shop is closed, for whole days. Only owners do that. */
@Component({
  selector: 'app-time-off-form',
  imports: [
    AppointmentSubject,
    DayControl,
    Field,
    FieldControl,
    FormActions,
    Message,
    Notice,
    Page,
    ReactiveFormsModule,
    RouterLink,
    SaveForm,
  ],
  templateUrl: './time-off-form.html',
  styleUrl: './time-off-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimeOffForm implements OnInit {
  /** The day that the calendar was showing. */
  readonly day = input<string>();

  protected readonly formats = inject(Formats);
  protected readonly t = inject(Texts).t;
  private readonly appointmentsApi = inject(AppointmentsApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly shop = SHOP;
  protected readonly whoMessages: FieldMessages = { REQUIRED: 'timeOff.whoMissing' };
  protected readonly fromMessages: FieldMessages = {
    INVALID_FORMAT: 'workForm.dateFormat',
    OUT_OF_RANGE: 'workForm.dateRange',
    TAKEN: 'timeOff.busy',
  };
  protected readonly toMessages: FieldMessages = {
    INVALID_FORMAT: 'workForm.dateFormat',
    OUT_OF_RANGE: 'timeOff.range',
  };

  protected readonly form = inject(NonNullableFormBuilder).group({
    who: ['', required],
    fromDay: ['', required],
    toDay: ['', [required, (control: AbstractControl<string>) => this.lastDayRule(control)]],
    notes: ['', maxTextLength(500)],
  });
  private readonly typed = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  private readonly copy = inject(OFFLINE_COPY);
  /** Whoever is off must have no appointments, and only the server knows them all. */
  protected readonly signalMissing = computed(() => this.copy?.asOf() !== undefined);
  /** What somebody has typed already stays on the screen. */
  protected readonly isBegun = computed(() => {
    this.typed();
    return this.form.dirty;
  });
  protected readonly isShop = computed(() => this.typed().who === SHOP);
  /** The days, once both ends make sense. */
  private readonly days = computed(
    () => {
      const { fromDay, toDay } = this.typed();
      const from = readDay(fromDay);
      const to = readDay(toDay);
      return from !== undefined && to !== undefined && isPeriod(from, to)
        ? { from, to }
        : undefined;
    },
    { equal: (one, other) => one?.from === other?.from && one?.to === other?.to },
  );
  protected readonly calendar = loader(this.days, (days) => this.appointmentsApi.calendar(days));
  protected readonly mechanics = linkedSignal<MechanicSummary[] | undefined, MechanicSummary[]>({
    // A phone does not know the whole team.
    source: () => (this.calendar.withoutSignal() ? undefined : this.calendar.data()?.mechanics),
    computation: (team, before) => team ?? before?.value ?? [],
  });
  protected readonly mechanic = computed(() =>
    this.mechanics().find(({ id }) => id === this.typed().who),
  );
  protected readonly messageParams = computed(() => ({ name: this.mechanic()?.fullName ?? '' }));
  /** What keeps the colleague busy then. It has to be moved first. */
  protected readonly toMove = computed(() =>
    (this.calendar.data()?.appointments ?? []).filter(
      ({ mechanic, status }) =>
        mechanic?.id === this.typed().who && (status === 'CONFIRMED' || status === 'IN_SHOP'),
    ),
  );

  protected readonly back = computed(() => ({
    address: this.visits.lastAddressOf('/calendar'),
    name: this.t('calendar.title'),
  }));

  private readonly creation = new Repeatable<CreateTimeOffRequest>();

  constructor() {
    inject(UnsavedChanges).watch(this.form);
    const { who, fromDay, toDay } = this.form.controls;
    let last = '';
    fromDay.valueChanges.pipe(distinctUntilChanged(), takeUntilDestroyed()).subscribe((from) => {
      const [before, day] = [readDay(last), readDay(from)];
      // As many days as before, from the new first one on.
      const to = readDay(toDay.value);
      if (day !== undefined) {
        const length =
          before !== undefined && to !== undefined && isPeriod(before, to)
            ? daysBetween(before, to)
            : 0;
        toDay.setValue(addDays(day, length));
        last = from;
      }
    });
    merge(who.valueChanges, toDay.valueChanges)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (fromDay.hasError('TAKEN')) {
          fromDay.updateValueAndValidity();
        }
      });
  }

  ngOnInit(): void {
    const day = readDay(this.day()) ?? this.formats.today();
    this.form.reset({ fromDay: day, toDay: day });
  }

  protected readonly save: Work = async (stillOpen) => {
    const { who, fromDay, toDay, notes } = this.form.getRawValue();
    try {
      await this.creation.send(
        {
          mechanicId: who === SHOP ? undefined : who,
          fromDay,
          toDay,
          notes: notes.trim() || undefined,
        },
        (body, key) => this.appointmentsApi.createTimeOff(body, key),
      );
    } catch (error) {
      if (toProblem(error).code === 'MECHANIC_BUSY') {
        this.calendar.reload();
      }
      throw error;
    }
    this.form.markAsPristine();
    if (stillOpen()) {
      await this.visits.returnTo(this.back().address, { replaceUrl: true });
    }
    await this.overlays.notify(this.t('timeOff.saved'));
  };

  private lastDayRule({ value, parent }: AbstractControl<string>) {
    const from = parent?.get('fromDay')?.value as string | undefined;
    const isAllowed =
      value === '' ||
      !from ||
      (value >= this.formats.today() && value >= from && daysBetween(from, value) < LONGEST);
    return isAllowed ? null : { OUT_OF_RANGE: true };
  }
}

function isPeriod(from: string, to: string): boolean {
  const length = daysBetween(from, to);
  return length >= 0 && length < LONGEST;
}
