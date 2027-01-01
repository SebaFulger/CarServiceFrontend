import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin, map, of } from 'rxjs';
import { loader } from '../../core/api/loader';
import {
  AnnouncementOutlook,
  Appointment,
  AppointmentOutlook,
  MessageBarrier,
} from '../../core/api/models';
import { MessagesApi } from '../../core/api/messages-api';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { onReturn } from '../../core/layout/on-return';
import { Session } from '../../core/session/session';
import { BARRIER_TEXTS } from '../../shared/messages/barrier-texts';
import { MessageRows } from '../../shared/messages/message-rows';
import { MessageWords } from '../../shared/messages/message-words';
import { PhoneLink } from '../../shared/phone-link/phone-link';

/** The most that the API gives at once. One appointment never has that many. */
const ALL = 100;

/** What a sentence is about: the appointment as it is, or what would follow if somebody did this now. */
type Case = 'now' | 'ifConfirmed' | 'ifCancelled';

/** What the customer has heard of an appointment, and what they will. All of it is what the server says. */
@Component({
  selector: 'app-appointment-messages',
  imports: [MessageRows, PhoneLink, RouterLink],
  template: `
    @if (known.problem()) {
      <h2>{{ t('appointment.messages') }}</h2>
      <p class="outlook">
        {{ t('reach.failed') }}
        <button class="link" type="button" (click)="known.reload()">{{ t('action.retry') }}</button>
      </p>
    } @else {
      @if (isAnything()) {
        <h2>{{ t('appointment.messages') }}</h2>
      }
      <div role="status">
        @if (sentence() || countsOn()) {
          <div class="outlook">
            <p>{{ countsOn() }} {{ sentence() }}</p>
            @if (shown()?.barrier !== undefined) {
              @if (phone(); as phone) {
                <app-phone-link class="numeric" [phone]="phone" />
              }
            }
            @if (shown()?.barrier === 'SWITCHED_OFF' && session.isOwner()) {
              <a class="link" routerLink="/shop/settings">{{ t('notices.title') }}</a>
            }
          </div>
        }
        @for (former of formerCustomers(); track former.customer.id) {
          <div class="outlook">
            <p>
              {{ t('reach.former', { name: former.customer.name, day: formats.day(former.day) }) }}
            </p>
            @if (former.customer.phone; as phone) {
              <app-phone-link class="numeric" [phone]="phone" />
            }
          </div>
        }
      </div>
      @if (told().length > 0) {
        <app-message-rows [messages]="told()" />
      }
    }
  `,
  styleUrl: './appointment-messages.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppointmentMessages {
  readonly appointment = input.required<Appointment>();

  protected readonly session = inject(Session);
  protected readonly t = inject(Texts).t;
  protected readonly formats = inject(Formats);
  private readonly words = inject(MessageWords);
  private readonly messagesApi = inject(MessagesApi);

  /** With each change of the appointment another message may be due, and what was true before it is not shown any more. */
  protected readonly known = loader(
    this.appointment,
    ({ id, version, customer }) =>
      forkJoin({
        outlook: this.messagesApi.ofAppointment(id),
        // Whoever had the appointment before has messages too, and they are not about the customer of now.
        messages:
          customer === undefined
            ? of({ items: [] })
            : this.messagesApi.list({ appointmentId: id, customerId: customer.id, size: ALL }),
      }).pipe(map((facts) => ({ ...facts, version }))),
    ({ version }) => version === this.appointment().version,
  );
  private readonly outlook = computed(
    (): AppointmentOutlook | undefined => this.known.data()?.outlook,
  );
  /** The sentence says what still waits. */
  protected readonly told = computed(() =>
    (this.known.data()?.messages.items ?? []).filter(({ status }) => status !== 'WAITING'),
  );
  protected readonly formerCustomers = computed(() => this.outlook()?.formerCustomers ?? []);
  /** As long as it is not promised, what promising it would bring. */
  protected readonly shown = computed(
    (): AnnouncementOutlook | undefined => this.outlook()?.ifConfirmed ?? this.outlook()?.now,
  );
  protected readonly sentence = computed(() => {
    const outlook = this.outlook();
    return this.say(this.shown(), outlook?.ifConfirmed === undefined ? 'now' : 'ifConfirmed');
  });
  /** They still count on another time than the one above, and nobody else on this page says so. */
  protected readonly countsOn = computed(() => {
    const announced = this.outlook()?.announced;
    const { day, startTime, status } = this.appointment();
    const isTrue =
      status !== 'CANCELLED' && announced?.day === day && announced.startTime === startTime;
    return announced === undefined || isTrue || announced.day < this.formats.today()
      ? ''
      : this.t('reach.countsOn', {
          day: this.formats.day(announced.day),
          time: announced.startTime,
        });
  });
  protected readonly isAnything = computed(
    () =>
      this.sentence() !== '' ||
      this.countsOn() !== '' ||
      this.formerCustomers().length > 0 ||
      this.told().length > 0,
  );
  protected readonly phone = computed(() => {
    const { customer, contactPhone } = this.appointment();
    return customer?.phone ?? contactPhone;
  });

  constructor() {
    // A message leaves after five minutes, and nobody sits through them.
    onReturn(() => {
      this.known.reload();
    });
  }

  /** What the customer will hear if the appointment is cancelled now, for whoever is about to do that. */
  ifCancelled(): string {
    const outlook = this.outlook();
    return outlook === undefined
      ? this.t('reach.notKnown')
      : this.say(outlook.ifCancelled, 'ifCancelled');
  }

  private say(outlook: AnnouncementOutlook | undefined, about: Case): string {
    const { message, barrier } = outlook ?? {};
    return [
      message && this.promise(message, about),
      barrier && this.obstacle(barrier, about, message !== undefined),
    ]
      .filter(Boolean)
      .join(' ');
  }

  private promise(
    { news, channel, at }: NonNullable<AnnouncementOutlook['message']>,
    about: Case,
  ): string {
    const how = this.words.how(channel);
    const when = this.words.isSoon(at)
      ? this.t('reach.soon')
      : this.t('reach.onMoment', { moment: this.formats.moment(at) });
    switch (about) {
      case 'ifConfirmed':
        return this.t('reach.ifConfirmed', { how });
      case 'ifCancelled':
        return this.t('reach.ifCancelled', { how, when });
      case 'now':
        return this.t(news === 'REMINDER' ? 'reach.reminder' : 'reach.gets', { how, when });
    }
  }

  /** All of them end with a call, because that is what a barrier means. */
  private obstacle(barrier: MessageBarrier, about: Case, comesAnyway: boolean): string {
    switch (barrier) {
      case 'TOO_LATE':
        return this.t(comesAnyway ? 'reach.maybeTooLate' : 'reach.tooLate');
      case 'NO_ANSWER':
        return this.t('reach.noAnswer');
      case 'NOT_TOLD':
        return this.t(this.notTold(about));
      case 'SWITCHED_OFF':
        return this.t('reach.nothing', { why: this.t('reach.off') });
      default: {
        const why = BARRIER_TEXTS[barrier];
        return why === undefined
          ? this.t('reach.call')
          : this.t('reach.nothing', { why: this.t(why) });
      }
    }
  }

  private notTold(about: Case) {
    if (about === 'ifCancelled') {
      return 'reach.cancelledSilently';
    }
    return this.appointment().status === 'CANCELLED'
      ? 'reach.cancellationNotTold'
      : 'reach.notTold';
  }
}
