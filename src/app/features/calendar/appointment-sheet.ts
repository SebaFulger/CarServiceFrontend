import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  calendarOutline,
  checkmarkDoneOutline,
  closeCircleOutline,
  ellipsisVerticalOutline,
  enterOutline,
  personRemoveOutline,
  timeOutline,
} from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';
import { AppointmentsApi } from '../../core/api/appointments-api';
import { Attempt } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { Appointment, AppointmentStatus } from '../../core/api/models';
import { toProblem } from '../../core/api/problem';
import { OFFLINE_COPY } from '../../core/device/offline-copy';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { PageTitle } from '../../core/layout/page-title';
import { Viewport } from '../../core/layout/viewport';
import { Visits } from '../../core/layout/visits';
import { MenuItem, Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { PhoneLink } from '../../shared/phone-link/phone-link';
import { formatPlate } from '../../shared/plate/format-plate';
import { Plate } from '../../shared/plate/plate';
import { AppointmentState } from './appointment-state';

/** What can be done with an appointment, apart from its main button. */
type Deed = 'move' | 'log' | 'IN_SHOP' | 'DONE' | 'NO_SHOW' | 'CANCELLED';

const DEEDS: Record<Deed, { readonly text: TextKey; readonly icon: string }> = {
  move: { text: 'appointment.move', icon: 'calendar-outline' },
  IN_SHOP: { text: 'appointment.arrived', icon: 'enter-outline' },
  DONE: { text: 'appointment.done', icon: 'checkmark-done-outline' },
  NO_SHOW: { text: 'appointment.noShow', icon: 'person-remove-outline' },
  log: { text: 'log.ofThis', icon: 'time-outline' },
  CANCELLED: { text: 'appointment.cancel', icon: 'close-circle-outline' },
};

/** One appointment: when, who comes, who looks after the car, and what happens next. */
@Component({
  selector: 'app-appointment-sheet',
  imports: [AppointmentState, IonIcon, Notice, Page, PhoneLink, Plate, ProblemMessage, RouterLink],
  templateUrl: './appointment-sheet.html',
  styleUrl: './appointment-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppointmentSheet {
  readonly id = input.required<string>();

  protected readonly session = inject(Session);
  protected readonly formats = inject(Formats);
  protected readonly wide = inject(Viewport).wide;
  protected readonly t = inject(Texts).t;
  protected readonly deedTexts = DEEDS;
  private readonly problemTexts = inject(ProblemTexts);
  private readonly appointmentsApi = inject(AppointmentsApi);
  private readonly overlays = inject(Overlays);
  private readonly router = inject(Router);
  private readonly visits = inject(Visits);

  /** What is known stays while it is asked for again after a change. */
  protected readonly appointment = loader(
    this.id,
    (id) => this.appointmentsApi.get(id),
    ({ id }) => id === this.id(),
  );
  protected readonly change = new Attempt();
  protected readonly problem = computed(() => {
    const problem = this.change.problem();
    const name = this.appointment.data()?.mechanic?.fullName ?? '';
    return (
      problem &&
      this.problemTexts.describe(problem, {
        MECHANIC_BUSY: this.t('appointment.busy', { name }),
        STALE_VERSION: this.t('appointment.stale'),
      })
    );
  });

  private readonly copy = inject(OFFLINE_COPY);
  /** Then the work can be begun, but nothing about the appointment can be changed. */
  protected readonly signalMissing = computed(() => this.copy?.asOf() !== undefined);

  /** What was only asked for has to be promised, and what was cancelled can be promised again. */
  protected readonly isOpen = computed(() => {
    const status = this.appointment.data()?.status;
    return status === 'REQUESTED' || status === 'CANCELLED' || status === 'NO_SHOW';
  });
  /** Those who only read have nothing to press as long as there is no job. */
  protected readonly hasMain = computed(() => {
    const appointment = this.appointment.data();
    return (
      appointment !== undefined &&
      (appointment.serviceRecordId !== undefined ||
        (this.session.canEdit() && !(this.isOpen() && this.signalMissing())))
    );
  });
  /** Everything that would change something. */
  protected readonly deeds = computed((): Deed[] => {
    const status = this.appointment.data()?.status;
    if (status === undefined || !this.session.canEdit() || this.signalMissing()) {
      return [];
    }
    return (['move', 'IN_SHOP', 'DONE', 'NO_SHOW', 'CANCELLED'] as const).filter(
      (deed) => deed !== status,
    );
  });
  protected readonly workAddress = computed(() => {
    const vehicle = this.appointment.data()?.vehicle;
    return vehicle === undefined
      ? '/service-records/new'
      : `/vehicles/${vehicle.id}/service-records/new`;
  });

  protected readonly back = computed(() => {
    const vehicle = this.appointment.data()?.vehicle;
    const vehicleSheet = vehicle && `/vehicles/${vehicle.id}`;
    return vehicleSheet !== undefined && this.visits.isBehind(vehicleSheet)
      ? { address: vehicleSheet, name: this.t('vehicle.title') }
      : { address: this.visits.lastAddressOf('/calendar'), name: this.t('calendar.title') };
  });

  constructor() {
    addIcons({
      calendarOutline,
      checkmarkDoneOutline,
      closeCircleOutline,
      ellipsisVerticalOutline,
      enterOutline,
      personRemoveOutline,
      timeOutline,
    });
    const title = inject(PageTitle);
    effect(() => {
      const appointment = this.appointment.data();
      if (appointment !== undefined) {
        const { day, startTime, vehicle, contactName } = appointment;
        const who =
          vehicle === undefined
            ? (contactName ?? this.t('calendar.unknownVehicle'))
            : formatPlate(vehicle.licensePlate);
        title.showSubject(
          this.t('appointment.subject', { day: this.formats.day(day), time: startTime, who }),
        );
      }
    });
  }

  protected async openMenu(): Promise<void> {
    const appointment = this.appointment.data();
    if (appointment === undefined) {
      return;
    }
    const deeds = [...this.deeds()];
    if (this.session.isOwner()) {
      deeds.splice(-1, 0, 'log');
    }
    const choice = await this.overlays.choose(
      `${this.formats.day(appointment.day)}, ${appointment.startTime}`,
      deeds.map((id): MenuItem<Deed> => ({
        id,
        text: this.t(DEEDS[id].text),
        icon: DEEDS[id].icon,
        destructive: id === 'CANCELLED',
      })),
    );
    if (choice !== undefined) {
      await this.do(choice, appointment);
    }
  }

  protected async do(deed: Deed, appointment: Appointment): Promise<void> {
    switch (deed) {
      case 'move':
        await this.router.navigate(['/appointments', appointment.id, 'edit']);
        break;
      case 'log':
        await this.router.navigate(['/audit-log'], { queryParams: { subjectId: appointment.id } });
        break;
      case 'CANCELLED':
        if (await this.isMeant(appointment)) {
          await this.set(deed, appointment);
        }
        break;
      default:
        await this.set(deed, appointment);
    }
  }

  /** Whatever is left out of a change is cleared, so all of the appointment goes along. */
  protected async set(status: AppointmentStatus, appointment: Appointment): Promise<void> {
    await this.change.run(async (stillOpen) => {
      const { id, day, startTime, endTime, mechanic, vehicle, notes, version } = appointment;
      const { contactName, contactPhone } = appointment;
      try {
        await firstValueFrom(
          this.appointmentsApi.update(id, {
            day,
            startTime,
            endTime,
            status,
            mechanicId: mechanic?.id,
            vehicleId: vehicle?.id,
            contactName,
            contactPhone,
            notes,
            version,
          }),
        );
      } catch (error) {
        if (toProblem(error).code === 'STALE_VERSION') {
          this.appointment.reload();
        }
        throw error;
      }
      if (stillOpen()) {
        this.appointment.reload();
      }
    });
  }

  private isMeant({ day, startTime }: Appointment): Promise<boolean> {
    return this.overlays.confirm({
      title: this.t('appointment.cancelTitle', { day: this.formats.day(day), time: startTime }),
      text: this.t('appointment.cancelText'),
      confirm: this.t('appointment.cancelConfirm'),
      cancel: this.t('appointment.keep'),
      destructive: true,
    });
  }
}
