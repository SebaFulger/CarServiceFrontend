import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  checkmarkOutline,
  createOutline,
  ellipsisVerticalOutline,
  notificationsOffOutline,
} from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';
import { AppointmentsApi } from '../../core/api/appointments-api';
import { Attempt } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { MaintenanceApi } from '../../core/api/maintenance-api';
import { MessagesApi } from '../../core/api/messages-api';
import {
  Appointment,
  JobTemplateSummary,
  Maintenance,
  NoticeKind,
  ReminderOutlook,
  Vehicle,
} from '../../core/api/models';
import { addDays, daysBetween } from '../../core/i18n/days';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { Viewport } from '../../core/layout/viewport';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { hasFallenAway } from '../../shared/appointments/appointment';
import { AppointmentState } from '../../shared/appointments/appointment-state';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';
import { MessageWords } from '../../shared/messages/message-words';
import { formatPlate } from '../../shared/plate/format-plate';

/** The calendar has no more than a year at once. */
const MOST_DAYS = 365;

/** One line of what is ahead of a car. */
interface Upcoming {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  /** What to make of it, such as that the day has passed. */
  readonly note?: string;
  /** What the customer knows of it, or when they will hear. */
  readonly told?: string;
  readonly isLate: boolean;
  /** Nobody can say when, if it is missing. */
  readonly day?: string;
  /** Left out for the papers, which are changed with the car, and for appointments. */
  readonly job?: JobTemplateSummary;
  readonly appointment?: Appointment;
}

/** What is ahead of a car: when it comes, what it needs next, and its papers, the earliest first. */
@Component({
  selector: 'app-upcoming-work',
  imports: [AppointmentState, IonIcon, Notice, ProblemMessage, RouterLink],
  templateUrl: './upcoming-work.html',
  styleUrl: './upcoming-work.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpcomingWork {
  readonly vehicle = input.required<Vehicle>();

  protected readonly session = inject(Session);
  protected readonly wide = inject(Viewport).wide;
  protected readonly problemTexts = inject(ProblemTexts);
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly formats = inject(Formats);
  private readonly maintenanceApi = inject(MaintenanceApi);
  private readonly appointmentsApi = inject(AppointmentsApi);
  private readonly messagesApi = inject(MessagesApi);
  private readonly words = inject(MessageWords);
  private readonly overlays = inject(Overlays);
  private readonly router = inject(Router);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly plan = loader(
    computed(() => this.vehicle().id),
    (id) => this.maintenanceApi.list(id),
  );
  private readonly visits = loader(
    computed(() => this.vehicle().id),
    (vehicleId) => {
      const from = this.formats.today();
      return this.appointmentsApi.calendar({ vehicleId, from, to: addDays(from, MOST_DAYS) });
    },
  );
  /** What the customer knows of it and will hear. Without one there is nobody to tell. */
  private readonly outlook = loader(
    computed(() => (this.vehicle().customer === undefined ? undefined : this.vehicle().id)),
    (id) => this.messagesApi.ofVehicle(id),
  );
  /** All of them fail together without a signal, so it is said once. */
  protected readonly problem = computed(
    () => this.plan.problem() ?? this.visits.problem() ?? this.outlook.problem(),
  );
  protected readonly loading = computed(() => this.plan.loading() || this.visits.loading());
  protected readonly stopping = new Attempt();
  protected readonly items = computed(() =>
    [
      ...this.appointments(),
      ...this.papers(),
      ...(this.plan.data()?.items ?? []).map((item) => this.describe(item)),
    ].sort((one, other) =>
      one.day === undefined || other.day === undefined
        ? Number(one.day === undefined) - Number(other.day === undefined)
        : one.day.localeCompare(other.day),
    ),
  );

  constructor() {
    addIcons({
      addOutline,
      checkmarkOutline,
      createOutline,
      ellipsisVerticalOutline,
      notificationsOffOutline,
    });
  }

  protected addressOf({ id }: JobTemplateSummary, change: 'interval' | 'done'): string {
    return `/vehicles/${this.vehicle().id}/maintenance/${id}/${change}`;
  }

  protected async openMenu(job: JobTemplateSummary): Promise<void> {
    const choice = await this.overlays.choose(job.name, [
      { id: 'interval', text: this.t('upcoming.otherInterval'), icon: 'create-outline' },
      { id: 'done', text: this.t('upcoming.doneElsewhere'), icon: 'checkmark-outline' },
      { id: 'stop', text: this.t('upcoming.stop'), icon: 'notifications-off-outline' },
    ]);
    if (choice === 'stop') {
      await this.stop(job);
    } else if (choice !== undefined) {
      await this.router.navigateByUrl(this.addressOf(job, choice));
    }
  }

  protected async stop({ id, name }: JobTemplateSummary): Promise<void> {
    const plate = formatPlate(this.vehicle().licensePlate);
    const confirmed = await this.overlays.confirm({
      title: this.t('upcoming.stopTitle', { name, plate }),
      text: this.t('upcoming.stopText'),
      confirm: this.t('upcoming.stop'),
    });
    if (confirmed) {
      await this.stopping.run(async (stillOpen) => {
        await firstValueFrom(this.maintenanceApi.delete(this.vehicle().id, id));
        if (stillOpen()) {
          this.plan.reload();
          // The button that was pressed goes with its line.
          this.heading().nativeElement.focus();
        }
        await this.overlays.notify(this.t('upcoming.stopped', { name }));
      });
    }
  }

  protected reload(): void {
    this.plan.reload();
    this.visits.reload();
    this.outlook.reload();
  }

  private appointments(): Upcoming[] {
    return (this.visits.data()?.appointments ?? [])
      .filter((entry) => !hasFallenAway(entry) && entry.status !== 'DONE')
      .map((appointment) => ({
        id: appointment.id,
        name: this.t('appointment.title'),
        text: this.t('upcoming.at', {
          day: this.formats.longDay(appointment.day),
          time: appointment.startTime,
        }),
        note: appointment.mechanic?.fullName ?? this.t('calendar.nobody'),
        isLate: false,
        day: appointment.day,
        appointment,
      }));
  }

  /** They still are good on their last day. */
  private papers(): Upcoming[] {
    const { inspectionExpiresOn, insuranceExpiresOn, roadTaxExpiresOn } = this.vehicle();
    const today = this.formats.today();
    const papers: [NoticeKind, TextKey, string | undefined][] = [
      ['INSPECTION', 'vehicle.inspection', inspectionExpiresOn],
      ['INSURANCE', 'vehicle.insurance', insuranceExpiresOn],
      ['ROAD_TAX', 'vehicle.roadTax', roadTaxExpiresOn],
    ];
    return papers.flatMap(([kind, name, until]) => {
      if (until === undefined) {
        return [];
      }
      const isLate = until < today;
      const day = this.formats.day(until);
      return {
        id: name,
        name: this.t(name),
        text: this.t(isLate ? 'vehicle.expired' : 'vehicle.validUntil', { day }),
        told: this.toldAbout(kind),
        isLate,
        day: until,
      };
    });
  }

  /** What the customer has heard of something, and when they will hear of it next. Nothing if that is not going to happen. */
  private toldAbout(
    kind: NoticeKind,
    { jobTemplate, estimated }: Partial<Maintenance> = {},
  ): string | undefined {
    const { told, next } =
      this.outlook
        .data()
        ?.items.find((item) => item.kind === kind && item.jobTemplateId === jobTemplate?.id) ?? {};
    const lines = [told && this.words.told(told), next && this.hears(next, told, estimated)];
    return lines.filter(Boolean).join(' ') || undefined;
  }

  private hears(
    { channel, day }: NonNullable<ReminderOutlook['next']>,
    told: ReminderOutlook['told'],
    estimated = false,
  ): string {
    const params = { how: this.words.how(channel), day: this.formats.day(day) };
    if (told !== undefined) {
      return this.t('told.hearsAgain', params);
    }
    if (day === this.formats.today()) {
      return this.t('told.hearsSoon', params);
    }
    return this.t(estimated ? 'told.hearsAround' : 'told.hearsOn', params);
  }

  private describe(item: Maintenance): Upcoming {
    const { jobTemplate, lastDoneOn, nextDueKm, nextDueOn, dueOn } = item;
    const mileage = nextDueKm === undefined ? undefined : this.formats.kilometres(nextDueKm);
    const day = nextDueOn === undefined ? undefined : this.formats.day(nextDueOn);
    let text = this.t(lastDoneOn === undefined ? 'upcoming.fromNext' : 'upcoming.unknown');
    if (mileage !== undefined && day !== undefined) {
      text = this.t('upcoming.both', { mileage, day });
    } else if (mileage !== undefined) {
      text = this.t('upcoming.byMileage', { mileage });
    } else if (day !== undefined) {
      text = this.t('upcoming.byDay', { day });
    }
    return {
      id: jobTemplate.id,
      name: jobTemplate.name,
      text,
      note: this.noteOn(item),
      told: this.toldAbout('MAINTENANCE', item),
      isLate: dueOn !== undefined && dueOn <= this.formats.today(),
      day: dueOn,
      job: jobTemplate,
    };
  }

  /** The page says it where a day is only worked out from how the car was driven. */
  private noteOn({ dueOn, estimated }: Maintenance): string | undefined {
    const today = this.formats.today();
    if (dueOn === undefined) {
      return undefined;
    }
    if (dueOn > today) {
      return estimated ? this.t('upcoming.estimated', { day: this.formats.day(dueOn) }) : undefined;
    }
    if (estimated) {
      return this.t('upcoming.lateEstimated');
    }
    const days = daysBetween(dueOn, today);
    return days === 0
      ? this.t('upcoming.now')
      : this.t('upcoming.late', { days: this.texts.count('count.days', days) });
  }
}
