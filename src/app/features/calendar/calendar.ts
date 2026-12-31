import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, chevronBackOutline, chevronForwardOutline } from 'ionicons/icons';
import { firstValueFrom, map } from 'rxjs';
import { AppointmentsApi } from '../../core/api/appointments-api';
import { Attempt } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { TimeOff } from '../../core/api/models';
import { ShopApi } from '../../core/api/shop-api';
import { OFFLINE_COPY } from '../../core/device/offline-copy';
import { addDays, addMonths, minutesOf, readDay, weekOf, weeksOfMonth } from '../../core/i18n/days';
import { Formats } from '../../core/i18n/formats';
import { Explained, ProblemTexts } from '../../core/i18n/problem-texts';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { ListAddress } from '../../core/layout/list-address';
import { onNewDay } from '../../core/layout/on-new-day';
import { onReturn } from '../../core/layout/on-return';
import { Viewport } from '../../core/layout/viewport';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { hasFallenAway } from '../../shared/appointments/appointment';
import { closureOn, openingOn } from '../../shared/appointments/open-days';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { Segmented } from '../../shared/segmented/segmented';
import { AppointmentRow } from '../../shared/appointments/appointment-row';
import { DayGrid } from './day-grid';
import { hoursOf, Share, sharesOf, Span } from './day-plan';
import { DayRows } from './day-rows';
import { Month } from './month';
import { Week } from './week';

type View = 'day' | 'week' | 'month';

const VIEWS = {
  day: { name: 'calendar.day', previous: 'calendar.previousDay', next: 'calendar.nextDay' },
  week: { name: 'calendar.week', previous: 'calendar.previousWeek', next: 'calendar.nextWeek' },
  month: {
    name: 'calendar.month',
    previous: 'calendar.previousMonth',
    next: 'calendar.nextMonth',
  },
} as const satisfies Record<View, Record<'name' | 'previous' | 'next', TextKey>>;

/** In the address, for what nobody has taken on yet. */
const NOBODY = 'none';
/** Until the hours of the shop are known. */
const USUAL_HOURS: Span = { from: minutesOf('08:00'), to: minutesOf('17:00') };
/** Where the arrow keys mean something else. */
const HAS_ARROWS = 'input, select, textarea, ion-alert, ion-action-sheet';

/** The appointments of the shop by day, week or month. All of its times are those of the shop, wherever the browser is. */
@Component({
  selector: 'app-calendar',
  imports: [
    AppointmentRow,
    DayGrid,
    DayRows,
    IonIcon,
    Month,
    Notice,
    Page,
    ProblemMessage,
    RouterLink,
    Segmented,
    Week,
  ],
  templateUrl: './calendar.html',
  styleUrl: './calendar.css',
  host: { '(document:keydown)': 'press($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarPage {
  // Bound to the address, which anyone may have edited.
  readonly view = input<string>();
  readonly day = input<string>();
  /** Whose day a phone shows. */
  readonly mechanicId = input<string>();

  protected readonly session = inject(Session);
  protected readonly wide = inject(Viewport).wide;
  protected readonly formats = inject(Formats);
  protected readonly problemTexts = inject(ProblemTexts);
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly address = inject(ListAddress);
  private readonly appointmentsApi = inject(AppointmentsApi);
  private readonly shopApi = inject(ShopApi);
  private readonly overlays = inject(Overlays);
  private readonly copy = inject(OFFLINE_COPY);

  /** Counts how often someone has come back to this page, and the days that begin while it lies open. */
  private readonly moments = signal(0);
  protected readonly today = computed(() => {
    this.moments();
    return this.formats.today();
  });
  protected readonly shownView = computed((): View => {
    const view = this.view();
    return view === 'week' || view === 'month' ? view : 'day';
  });
  protected readonly shownDay = computed(() => readDay(this.day()) ?? this.today());
  protected readonly names = computed(() => VIEWS[this.shownView()]);
  protected readonly views = computed(() =>
    (Object.keys(VIEWS) as View[]).map((value) => ({ value, text: this.t(VIEWS[value].name) })),
  );
  private readonly range = computed(
    () => {
      const day = this.shownDay();
      switch (this.shownView()) {
        case 'day':
          return { from: day, to: day };
        case 'week':
          return ends(weekOf(day));
        case 'month':
          return ends(weeksOfMonth(day).flat());
      }
    },
    { equal: (one, other) => one.from === other.from && one.to === other.to },
  );
  protected readonly showsToday = computed(() => {
    const { from, to } = this.range();
    return from <= this.today() && this.today() <= to;
  });
  protected readonly title = computed(() => {
    const day = this.shownDay();
    const { from, to } = this.range();
    switch (this.shownView()) {
      case 'day': {
        const text = this.formats.longDay(day);
        return day === this.today() ? this.t('calendar.isToday', { day: text }) : text;
      }
      case 'week':
        return this.formats.period(from, to);
      case 'month':
        return this.formats.month(day);
    }
  });

  /** The same days stay while they are asked for again. Others go, because their appointments would pass for the new ones. */
  protected readonly calendar = loader(
    this.range,
    (range) =>
      this.appointmentsApi.calendar(range).pipe(map((calendar) => ({ ...calendar, ...range }))),
    ({ from, to }) => from === this.range().from && to === this.range().to,
  );
  protected readonly settings = loader(
    () => 'settings',
    () => this.shopApi.settings(),
    () => true,
  );
  /** What a phone keeps says neither when the shop is open nor who is off, so no hour may look free. */
  protected readonly fromPhone = this.calendar.withoutSignal;
  /** Without the hours of the shop there is still a calendar. */
  protected readonly ready = computed(() =>
    this.settings.data() === undefined && this.settings.problem() === undefined && !this.fromPhone()
      ? undefined
      : this.calendar.data(),
  );
  protected readonly openingHours = computed(() =>
    this.fromPhone() ? undefined : this.settings.data()?.openingHours,
  );
  /** A phone keeps today and the next three days. */
  protected readonly explained = computed((): Explained => {
    const text = this.t('calendar.needsSignal');
    return this.copy?.asOf() === undefined ? {} : { OFFLINE: text, TIMEOUT: text };
  });

  protected readonly shares = computed((): Share[] => {
    const calendar = this.calendar.data();
    const own = this.session.user()?.id;
    const shares = calendar === undefined ? [] : sharesOf(this.shownDay(), calendar);
    return this.wide()
      ? shares
      : [
          ...shares.filter(({ mechanic }) => mechanic?.id === own),
          ...shares.filter(({ mechanic }) => mechanic?.id !== own),
        ];
  });
  /** Whose day a phone shows. */
  protected readonly share = computed(() => {
    const wanted = this.mechanicId();
    const shares = this.shares();
    return (
      shares.find((share) => idOf(share) === wanted) ??
      (wanted === NOBODY
        ? { appointments: [] }
        : (shares.find(({ mechanic }) => mechanic !== undefined) ?? shares.at(0)))
    );
  });
  protected readonly people = computed(() =>
    this.shares().map((share) => {
      const name = share.mechanic?.fullName ?? this.t('calendar.nobody');
      const { length } = share.appointments;
      const text = share.timeOff
        ? this.t('calendar.off')
        : this.texts.count('count.appointments', length);
      return { id: idOf(share), name: this.t('calendar.named', { name, text }) };
    }),
  );
  /** Someone has to take it on, and a phone shows one mechanic at a time. */
  protected readonly nobodys = computed(() => {
    const shares = this.shares();
    const count = shares.find(({ mechanic }) => mechanic === undefined)?.appointments.length ?? 0;
    return count === 0 || this.shown() === NOBODY
      ? undefined
      : this.t('calendar.named', {
          name: this.t('calendar.nobody'),
          text: this.texts.count('count.appointments', count),
        });
  });
  protected readonly shown = computed(() => {
    const share = this.share();
    return share && idOf(share);
  });

  protected readonly closure = computed(() => {
    const calendar = this.calendar.data();
    return calendar && closureOn(this.shownDay(), calendar);
  });
  protected readonly opening = computed(() =>
    this.closure() === undefined ? openingOn(this.shownDay(), this.openingHours()) : undefined,
  );
  protected readonly isClosed = computed(
    () =>
      this.closure() !== undefined ||
      (this.openingHours() !== undefined && this.opening() === undefined),
  );
  /** Nothing if the shop is closed and nobody comes. */
  protected readonly hours = computed(() => {
    const appointments = this.shares().flatMap((share) => share.appointments);
    const hours = hoursOf(this.opening(), appointments);
    return this.isClosed() || this.openingHours() !== undefined
      ? hours
      : join(USUAL_HOURS, hoursOf(undefined, appointments));
  });
  /** When there could be room for somebody. Nobody is promised an hour that may be a Sunday. */
  protected readonly openTimes = computed((): Span | undefined => {
    const opening = this.opening();
    return opening && { from: minutesOf(opening.opens), to: minutesOf(opening.closes) };
  });
  protected readonly fallenAway = computed(() => {
    const share = this.share();
    return (this.calendar.data()?.appointments ?? []).filter(
      (entry) =>
        hasFallenAway(entry) && (this.wide() || entry.mechanic?.id === share?.mechanic?.id),
    );
  });
  /** What is read out once a day has arrived. */
  protected readonly found = computed(() => {
    const calendar = this.ready();
    const count = calendar?.appointments.filter((entry) => !hasFallenAway(entry)).length;
    if (count === undefined) {
      return this.calendar.problem() === undefined ? this.t('action.loading') : '';
    }
    return count === 0 && this.shownView() === 'day'
      ? this.t('calendar.emptyDay')
      : this.texts.count('count.appointments', count);
  });

  protected readonly bookable = computed(
    () => this.session.canEdit() && this.shownDay() >= this.today() && !this.fromPhone(),
  );
  /** What the form begins with. Nobody books for a day that has passed. */
  protected readonly booking = computed(() => {
    const inDay = this.shownView() === 'day';
    return {
      day: inDay && this.shownDay() > this.today() ? this.shownDay() : undefined,
      mechanicId: inDay && !this.wide() ? this.share()?.mechanic?.id : undefined,
    };
  });
  protected readonly removal = new Attempt();

  constructor() {
    addIcons({ addOutline, chevronBackOutline, chevronForwardOutline });
    onReturn(() => {
      this.moments.update((count) => count + 1);
      this.calendar.reload();
    });
    // Whoever has chosen a day has it in the address, and stays there.
    onNewDay(() => {
      this.moments.update((count) => count + 1);
    });
  }

  protected choose(view: View): void {
    this.address.show({ view: view === 'day' ? undefined : view });
  }

  protected chooseMechanic(mechanicId: string): void {
    this.address.show({ mechanicId });
  }

  protected move(by: 1 | -1): void {
    const day = this.shownDay();
    switch (this.shownView()) {
      case 'day':
        this.show(addDays(day, by));
        break;
      case 'week':
        this.show(addDays(day, 7 * by));
        break;
      case 'month':
        this.show(addMonths(day, by));
        break;
    }
  }

  /** Without a day in the address the page follows the calendar on the wall. */
  protected show(day: string | undefined): void {
    this.address.show({ day: day === this.today() ? undefined : day });
  }

  protected press(event: KeyboardEvent): void {
    const { key, target } = event;
    const isMeant =
      (key === 'ArrowLeft' || key === 'ArrowRight') &&
      !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) &&
      !(target instanceof Element && target.closest(HAS_ARROWS) !== null);
    if (isMeant) {
      event.preventDefault();
      this.move(key === 'ArrowLeft' ? -1 : 1);
    }
  }

  protected async remove({ id, mechanic, fromDay, toDay }: TimeOff): Promise<void> {
    const confirmed = await this.overlays.confirm({
      title: this.t('timeOff.deleteTitle'),
      text: this.t('timeOff.deleteText', {
        name: mechanic?.fullName ?? this.t('timeOff.shop'),
        days: this.formats.period(fromDay, toDay),
      }),
      confirm: this.t('timeOff.delete'),
      destructive: true,
    });
    if (confirmed) {
      await this.removal.run(async (stillOpen) => {
        await firstValueFrom(this.appointmentsApi.deleteTimeOff(id));
        if (stillOpen()) {
          this.calendar.reload();
        }
        await this.overlays.notify(this.t('timeOff.deleted'));
      });
    }
  }
}

function ends(days: readonly string[]) {
  return { from: days[0], to: days[days.length - 1] };
}

function idOf({ mechanic }: Share): string {
  return mechanic?.id ?? NOBODY;
}

function join(one: Span, other: Span | undefined): Span {
  return other === undefined
    ? one
    : { from: Math.min(one.from, other.from), to: Math.max(one.to, other.to) };
}
