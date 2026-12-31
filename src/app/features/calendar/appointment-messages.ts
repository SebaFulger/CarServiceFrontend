import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin, map, of } from 'rxjs';
import { CustomersApi } from '../../core/api/customers-api';
import { loader } from '../../core/api/loader';
import { Appointment } from '../../core/api/models';
import { MessagesApi } from '../../core/api/messages-api';
import { ShopApi } from '../../core/api/shop-api';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { onReturn } from '../../core/layout/on-return';
import { Session } from '../../core/session/session';
import { MessageRows } from '../../shared/messages/message-rows';
import { MessageWords } from '../../shared/messages/message-words';
import { Barrier, BARRIER_TEXTS, reachOf } from '../../shared/messages/reach';
import { PhoneLink } from '../../shared/phone-link/phone-link';

/** The most that the API gives at once. One appointment never has that many. */
const ALL = 100;

interface Outlook {
  readonly text: string;
  /** Nothing leaves, so somebody has to call. */
  readonly call: boolean;
  /** An owner can change that in the settings. */
  readonly isOff?: boolean;
}

/** What the customer has heard of an appointment, and what they will. */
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
      @if (outlook() || told().length > 0) {
        <h2>{{ t('appointment.messages') }}</h2>
      }
      <div class="outlook" role="status">
        @if (outlook(); as outlook) {
          <p>{{ outlook.text }}</p>
          @if (outlook.call && phone(); as phone) {
            <app-phone-link class="numeric" [phone]="phone" />
          }
          @if (outlook.isOff && session.isOwner()) {
            <a class="link" routerLink="/shop/settings">{{ t('notices.title') }}</a>
          }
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
  private readonly formats = inject(Formats);
  private readonly words = inject(MessageWords);
  private readonly messagesApi = inject(MessagesApi);
  private readonly customersApi = inject(CustomersApi);
  private readonly shopApi = inject(ShopApi);

  /** With each change of the appointment another message may be due, and what was true before it is not shown any more. */
  protected readonly known = loader(
    this.appointment,
    ({ id, version, customer }) =>
      forkJoin({
        messages: this.messagesApi.list({ appointmentId: id, size: ALL }),
        settings: this.shopApi.settings(),
        customer: customer === undefined ? of(undefined) : this.customersApi.get(customer.id),
      }).pipe(map((facts) => ({ ...facts, version }))),
    ({ version }) => version === this.appointment().version,
  );
  private readonly messages = computed(() => this.known.data()?.messages.items ?? []);
  /** Without what the line above says already, and without what does not leave after all. */
  protected readonly told = computed(() =>
    this.messages().filter(
      ({ status, kind }) =>
        status !== 'WAITING' ||
        (kind === 'APPOINTMENT_REMINDER' && this.appointment().status === 'CONFIRMED'),
    ),
  );
  /** Whether they count on it because of us. Nobody can say that a message without an answer did not arrive. */
  private readonly hasHeard = computed(() =>
    this.messages().some(({ status }) => status === 'SENT' || status === 'UNKNOWN'),
  );
  private readonly reach = computed(() => {
    const known = this.known.data();
    return known && reachOf(known.customer, known.settings, 'APPOINTMENT');
  });
  protected readonly phone = computed(() => {
    const { customer, contactPhone } = this.appointment();
    return customer?.phone ?? contactPhone;
  });

  protected readonly outlook = computed((): Outlook | undefined => {
    const { status } = this.appointment();
    const reach = this.reach();
    const isAhead = status === 'REQUESTED' || status === 'CONFIRMED' || status === 'CANCELLED';
    if (reach === undefined || !isAhead || this.hasPassed()) {
      return undefined;
    }
    if (status === 'CANCELLED' && !this.hasHeard()) {
      return { text: this.t('reach.cancelledSilently'), call: true };
    }
    if (reach.channel === undefined) {
      const { barrier } = reach;
      return {
        text: this.nothing(barrier),
        call: true,
        isOff: barrier === 'off' || barrier === 'allOff',
      };
    }
    if (status === 'REQUESTED') {
      const how = this.words.how(reach.channel);
      return { text: this.t('reach.afterConfirming', { how }), call: false };
    }
    const next = this.messages().find(
      (message) => message.kind === 'APPOINTMENT' && message.status === 'WAITING',
    );
    if (next?.dueAt !== undefined) {
      const how = this.words.how(next.channel);
      return {
        text: this.words.isSoon(next.dueAt)
          ? this.t('reach.soon', { how })
          : this.t('reach.later', { how, moment: this.formats.moment(next.dueAt) }),
        call: false,
      };
    }
    return this.hasHeard() ? undefined : { text: this.t('reach.notTold'), call: true };
  });

  constructor() {
    // A message leaves after five minutes, and nobody sits through them.
    onReturn(() => {
      this.known.reload();
    });
  }

  /** What the customer will hear if the appointment is cancelled now, for whoever is about to do that. */
  ifCancelled(): string {
    const reach = this.reach();
    if (reach === undefined) {
      return this.t('reach.notKnown');
    }
    if (this.hasPassed()) {
      return this.t('reach.tooLate');
    }
    if (!this.hasHeard()) {
      return this.t('reach.cancelledSilently');
    }
    return reach.channel === undefined
      ? this.nothing(reach.barrier)
      : this.t('reach.cancelled', { how: this.words.how(reach.channel) });
  }

  private nothing(barrier: Barrier): string {
    // Whoever switched off all of them did not leave out the appointments.
    const why = barrier === 'allOff' ? 'reach.off' : BARRIER_TEXTS[barrier];
    return this.t('reach.nothing', { why: this.t(why) });
  }

  private hasPassed(): boolean {
    const { day, startTime } = this.appointment();
    const today = this.formats.today();
    return day < today || (day === today && startTime <= this.formats.timeNow());
  }
}
