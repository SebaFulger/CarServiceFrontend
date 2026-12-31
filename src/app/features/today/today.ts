import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';
import { defer, firstValueFrom, forkJoin, map, switchMap } from 'rxjs';
import { AppointmentsApi } from '../../core/api/appointments-api';
import { Attempt } from '../../core/api/attempt';
import { Loader, loader } from '../../core/api/loader';
import { Appointment, ServiceRecordQuery } from '../../core/api/models';
import { isConnectionProblem, toProblem } from '../../core/api/problem';
import { RemindersApi } from '../../core/api/reminders-api';
import { ReportsApi } from '../../core/api/reports-api';
import { ServiceRecordsApi } from '../../core/api/service-records-api';
import { ShopApi } from '../../core/api/shop-api';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { OUTBOX } from '../../core/device/outbox';
import { addMonths } from '../../core/i18n/days';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { everyMinute } from '../../core/layout/every-minute';
import { onReturn } from '../../core/layout/on-return';
import { Viewport } from '../../core/layout/viewport';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { hasFallenAway, workAddressOf } from '../../shared/appointments/appointment';
import { AppointmentRow } from '../../shared/appointments/appointment-row';
import { closureOn, covers, openingOn } from '../../shared/appointments/open-days';
import { CallNote } from '../../shared/due/call-note';
import { DueRow } from '../../shared/due/due-row';
import { onCallNoted } from '../../shared/due/noted-calls';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { OpenWork } from './open-work';

/** How many open jobs are shown here. The list has the rest. */
const JOBS = 5;
/** Beyond this the server gives no longer list. */
const MOST_CHANGED = 90;
const VEHICLES_TO_CALL = 3;

/** The first page: who comes today, what is unfinished, and whom to call. */
@Component({
  selector: 'app-today',
  imports: [
    AppointmentRow,
    CallNote,
    DueRow,
    IonIcon,
    NgTemplateOutlet,
    Notice,
    OpenWork,
    Page,
    ProblemMessage,
    RouterLink,
  ],
  templateUrl: './today.html',
  styleUrl: './today.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TodayPage {
  protected readonly session = inject(Session);
  protected readonly formats = inject(Formats);
  protected readonly wide = inject(Viewport).wide;
  protected readonly problemTexts = inject(ProblemTexts);
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  protected readonly count = this.texts.count;
  protected readonly workAddressOf = workAddressOf;
  private readonly overlays = inject(Overlays);
  private readonly appointmentsApi = inject(AppointmentsApi);
  private readonly recordsApi = inject(ServiceRecordsApi);
  private readonly remindersApi = inject(RemindersApi);
  private readonly reportsApi = inject(ReportsApi);
  private readonly shopApi = inject(ShopApi);
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly outbox = inject(OUTBOX);

  private readonly me = computed(() => this.session.user()?.id);
  /** Mechanics see their own day, and everyone else that of the shop. */
  protected readonly ownOnly = computed(() => this.session.user()?.role === 'MECHANIC');

  /** Counts how often somebody has come back to this page, and the minutes that it lies open. */
  private readonly moments = signal(0);
  private readonly dayHere = computed(() => {
    this.moments();
    return this.formats.today();
  });
  private readonly now = computed(() => {
    this.moments();
    return this.formats.timeNow();
  });

  /** A phone does not have them without a signal. Everything else on the page can do without. */
  protected readonly numbers = loader(
    () => 'numbers',
    () => this.reportsApi.today(),
    ({ day }) => day === this.dayHere(),
  );
  /** The clock of the server counts as soon as it has answered. */
  protected readonly day = computed(() => this.numbers.data()?.day ?? this.dayHere());

  protected readonly calendar = loader(
    this.day,
    (day) =>
      this.appointmentsApi
        .calendar({ from: day, to: day })
        .pipe(map((calendar) => ({ ...calendar, day }))),
    // Another day goes, because an empty one would pass for the new one.
    ({ day }) => day === this.day(),
  );
  /** Without a signal nobody can take on or book anything, but the work can be begun. */
  protected readonly canBook = computed(
    () => this.session.canEdit() && !this.calendar.withoutSignal(),
  );
  private readonly present = computed(
    () => this.calendar.data()?.appointments.filter((entry) => !hasFallenAway(entry)) ?? [],
  );
  /** What is on the list by time. A mechanic finds what nobody has taken on below it. */
  private readonly listed = computed(() =>
    this.ownOnly()
      ? this.present().filter(({ mechanic }) => mechanic?.id === this.me())
      : this.present(),
  );
  protected readonly ahead = computed(() =>
    this.listed().filter(({ status }) => status !== 'DONE'),
  );
  protected readonly done = computed(() => this.listed().filter(({ status }) => status === 'DONE'));
  /** Without what is done or begun: that is somebody's work already, although the appointment names nobody. */
  protected readonly nobodys = computed(() =>
    this.ownOnly()
      ? this.present().filter(
          ({ mechanic, status, serviceRecordId }) =>
            mechanic === undefined && status !== 'DONE' && serviceRecordId === undefined,
        )
      : [],
  );
  /** Whose job has not begun: a car that is here already, or the next one that comes. Those who are late come last. */
  protected readonly next = computed(() => {
    const waiting = this.session.canEdit()
      ? this.ahead().filter(
          ({ status, mechanic, serviceRecordId }) =>
            status !== 'REQUESTED' && mechanic?.id === this.me() && serviceRecordId === undefined,
        )
      : [];
    return (
      waiting.find(({ status, endTime }) => status === 'IN_SHOP' || endTime > this.now()) ??
      waiting.at(0)
    )?.id;
  });

  private readonly openJobs = computed(() => {
    const oldestFirst = { sort: 'SERVICE_DATE', direction: 'ASC' } as const;
    const all = { ...oldestFirst, mechanicId: this.ownOnly() ? this.me() : undefined };
    return {
      started: { ...all, status: 'IN_PROGRESS' },
      drafts: { ...all, status: 'DRAFT' },
    } as const satisfies Record<string, ServiceRecordQuery>;
  });
  protected readonly jobs = loader(
    this.openJobs,
    ({ started, drafts }) =>
      defer(() => this.countChanged()).pipe(
        map((changed) => JOBS + Math.min(changed, MOST_CHANGED)),
        switchMap((size) =>
          forkJoin({
            started: this.recordsApi.list({ ...started, size }),
            drafts: this.recordsApi.list({ ...drafts, size }),
          }),
        ),
      ),
    () => true,
  );
  /** The oldest of both kinds. */
  protected readonly openWork = computed(() => {
    const { started, drafts } = this.jobs.data() ?? {};
    return [...(started?.items ?? []), ...(drafts?.items ?? [])]
      .sort((one, other) => one.serviceDate.localeCompare(other.serviceDate))
      .slice(0, JOBS);
  });
  /** To all of it, if there is more. The list can be narrowed down to one kind at a time. */
  protected readonly moreWork = computed(() => {
    const { started, drafts } = this.jobs.data() ?? {};
    const kinds = [
      { noun: 'count.started', total: started?.totalItems ?? 0, query: this.openJobs().started },
      { noun: 'count.drafts', total: drafts?.totalItems ?? 0, query: this.openJobs().drafts },
    ] as const;
    return kinds[0].total + kinds[1].total > JOBS ? kinds.filter(({ total }) => total > 0) : [];
  });

  /** Mechanics get only their number. */
  protected readonly toCall = loader(
    () => (this.ownOnly() ? undefined : { told: false, size: VEHICLES_TO_CALL }),
    (query) => this.remindersApi.due(query),
    () => true,
  );

  protected readonly ready = computed(
    () =>
      isSettled(this.calendar) &&
      isSettled(this.jobs) &&
      // A phone cannot say why nobody comes, and with a weak signal it would take long to find out.
      (!this.isFree() || this.calendar.withoutSignal() || isSettled(this.settings)) &&
      (!this.mayBeNew() || isSettled(this.vehicles)),
  );
  /** Nothing of what this page is for has arrived, so it says so once. */
  protected readonly failure = computed(() =>
    this.jobs.problem() === undefined ? undefined : this.calendar.problem(),
  );
  /** Whoever has no signal has been told so already. */
  protected readonly numbersMissing = computed(() =>
    [this.numbers.problem(), this.toCall.problem()].some(
      (problem) => problem !== undefined && !isConnectionProblem(problem),
    ),
  );

  private readonly isFree = computed(
    () => this.calendar.data() !== undefined && this.present().length === 0,
  );
  /** Says why nobody comes. The calendar has it for those who want to know more. */
  private readonly settings = loader(
    () => (this.isFree() ? 'settings' : undefined),
    () => this.shopApi.settings(),
    () => true,
  );
  protected readonly restText = computed(() => {
    const calendar = this.calendar.data();
    const day = this.day();
    if (calendar === undefined) {
      return undefined;
    }
    const hours = this.settings.data()?.openingHours;
    const isClosed =
      closureOn(day, calendar) !== undefined ||
      (hours !== undefined && openingOn(day, hours) === undefined);
    if (isClosed) {
      return this.t('today.closed');
    }
    const isOff = calendar.timeOff.some(
      (off) => off.mechanic !== undefined && off.mechanic.id === this.me() && covers(off, day),
    );
    return isOff ? this.t('today.off') : undefined;
  });

  /** Only a shop with nothing at all to do is asked whether it has begun. */
  private readonly mayBeNew = computed(
    () =>
      this.session.canEdit() &&
      this.isFree() &&
      this.jobs.data() !== undefined &&
      this.openWork().length === 0,
  );
  private readonly vehicles = loader(
    () => (this.mayBeNew() ? { size: 1 } : undefined),
    (query) => this.vehiclesApi.list(query),
    () => true,
  );
  protected readonly isNew = computed(
    () => this.mayBeNew() && this.vehicles.data()?.totalItems === 0,
  );
  /** Nobody has ever saved the hours of this shop. */
  protected readonly hoursMissing = computed(
    () => this.session.isOwner() && this.isFree() && (this.settings.data()?.version ?? 0) < 0,
  );

  protected readonly months = computed(() => {
    const { day, thisMonth, lastMonth } = this.numbers.data() ?? {};
    if (day === undefined || thisMonth === undefined || lastMonth === undefined) {
      return undefined;
    }
    const inWords = ({ jobs, total }: typeof thisMonth) => ({
      jobs: this.count('count.finishedJobs', jobs),
      total: this.formats.money(total),
    });
    return [
      this.t('today.thisMonth', inWords(thisMonth)),
      this.t('today.lastMonth', {
        ...inWords(lastMonth),
        // The same days, as the server counts them. On the 31st that may be the 28th.
        day: Number(addMonths(day, -1).slice(8)),
      }),
    ];
  });

  protected readonly taking = new Attempt();
  protected readonly takingProblem = computed(() => {
    const problem = this.taking.problem();
    return (
      problem &&
      this.problemTexts.describe(problem, {
        MECHANIC_BUSY: this.t('today.busy'),
        STALE_VERSION: this.t('appointment.stale'),
      })
    );
  });

  constructor() {
    addIcons({ addOutline });
    onReturn(() => {
      this.moments.update((count) => count + 1);
      this.reload();
    });
    everyMinute(() => {
      const before = this.dayHere();
      this.moments.update((count) => count + 1);
      if (this.dayHere() !== before) {
        this.reload();
      }
    });
    onCallNoted(() => {
      this.reloadNumbers();
    });
  }

  protected reload(): void {
    this.calendar.reload();
    this.jobs.reload();
    this.reloadNumbers();
  }

  protected reloadNumbers(): void {
    this.numbers.reload();
    this.toCall.reload();
  }

  /** Any of these may be finished already, and only the phone knows. Then the next one takes its place. */
  private async countChanged(): Promise<number> {
    // At a start the phone has yet to read what waits.
    await this.outbox?.settled();
    const entries = this.outbox?.entries() ?? [];
    return entries.filter(({ kind }) => kind === 'change').length;
  }

  protected async take(appointment: Appointment): Promise<void> {
    await this.taking.run(async (stillOpen) => {
      try {
        await firstValueFrom(this.appointmentsApi.change(appointment, { mechanicId: this.me() }));
      } catch (error) {
        if (toProblem(error).code === 'STALE_VERSION') {
          this.calendar.reload();
        }
        throw error;
      }
      if (stillOpen()) {
        this.calendar.reload();
      }
      await this.overlays.notify(this.t('today.taken', { time: appointment.startTime }));
    });
  }
}

function isSettled({ data, problem }: Loader<unknown>): boolean {
  return data() !== undefined || problem() !== undefined;
}
