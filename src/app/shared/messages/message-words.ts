import { inject, Injectable } from '@angular/core';
import {
  ContactChannel,
  CustomerMessage,
  MessageKind,
  MessageReason,
  Told,
} from '../../core/api/models';
import { ServerClock } from '../../core/device/server-clock';
import { Formats } from '../../core/i18n/formats';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';

const CHANNELS: Partial<Record<ContactChannel, TextKey>> = {
  EMAIL: 'told.byEmail',
  SMS: 'told.bySms',
  PHONE: 'told.byPhone',
};

const KINDS: Partial<Record<MessageKind, TextKey>> = {
  INSPECTION: 'vehicle.inspection',
  INSURANCE: 'vehicle.insurance',
  ROAD_TAX: 'vehicle.roadTax',
  MAINTENANCE: 'messages.maintenance',
  APPOINTMENT: 'messages.appointment',
  APPOINTMENT_REMINDER: 'messages.reminder',
};

const REASONS: Partial<Record<MessageReason, TextKey>> = {
  ADDRESS_REFUSED: 'messages.addressRefused',
  GAVE_UP: 'messages.gaveUp',
  CHANGED: 'messages.changed',
  STOPPED: 'messages.stopped',
  SHOP_LIMIT: 'messages.shopLimit',
  CUSTOMER_LIMIT: 'messages.customerLimit',
  RESTORED: 'messages.restored',
  NOT_ALLOWED: 'messages.notAllowed',
};

/** What an SMS says in other words. Its limit may be that of a month, or the one for messages of any kind. */
const SMS_REASONS: typeof REASONS = {
  ADDRESS_REFUSED: 'messages.numberRefused',
  SHOP_LIMIT: 'messages.smsLimit',
};

/** What becomes of messages that wait for a customer, as far as anybody can say. */
export type WaitingFate = 'goes' | 'paused' | 'barred' | 'unknown';

const NOT_GOING: Record<Exclude<WaitingFate, 'goes'>, TextKey> = {
  paused: 'messages.waitingPaused',
  barred: 'messages.waitingBarred',
  unknown: 'messages.waitingUnknown',
};

/** An appointment that was changed is announced after five minutes, so that people can correct themselves. */
const SOON_MS = 10 * 60_000;

/** Says what customers were told and what became of it. Safe to call from a template. */
@Injectable({ providedIn: 'root' })
export class MessageWords {
  private readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);
  private readonly clock = inject(ServerClock);

  how(channel: ContactChannel): string {
    return this.t(CHANNELS[channel]);
  }

  isSoon(moment: string): boolean {
    return Date.parse(moment) - this.clock.now() <= SOON_MS;
  }

  /** What a message is about: ITP, 29 ian. 2027. */
  about({ kind, jobTemplate, aboutOn }: CustomerMessage): string {
    return this.t('messages.aboutDay', {
      what: jobTemplate?.name ?? this.t(KINDS[kind]),
      day: this.formats.day(aboutOn),
    });
  }

  /** What became of it, and what is left to do. */
  state(
    { status, channel, reason, by, createdAt, dueAt, sentAt }: CustomerMessage,
    fate: WaitingFate = 'goes',
  ): string {
    switch (status) {
      case 'WAITING':
        if (fate !== 'goes') {
          return this.t(NOT_GOING[fate]);
        }
        return dueAt === undefined || this.isSoon(dueAt)
          ? this.t('messages.waitingSoon')
          : this.t('messages.waiting', { moment: this.formats.moment(dueAt) });
      case 'UNKNOWN':
        return this.t('messages.unknown');
      case 'SENT': {
        const moment = this.formats.moment(sentAt ?? createdAt);
        if (channel === 'PHONE') {
          return by === undefined
            ? this.t('messages.called', { moment })
            : this.t('messages.calledBy', { name: by.fullName, moment });
        }
        return this.t(channel === 'SMS' ? 'messages.smsSent' : 'messages.emailSent', { moment });
      }
      default:
        return this.t(whyNot(channel, reason) ?? 'messages.skipped');
    }
  }

  /** What the customer knows about something that is due. */
  told({ status, channel, at }: Told): string {
    const params = { how: this.how(channel), day: this.formats.dayOf(at) };
    if (status === 'UNKNOWN') {
      return `${this.t('told.sent', params)} ${this.t('messages.unknown')}`;
    }
    return this.t(status === 'WAITING' ? 'told.hearsOn' : 'told.knows', params);
  }
}

function whyNot(channel: ContactChannel, reason?: MessageReason): TextKey | undefined {
  const ofSms = channel === 'SMS' && reason !== undefined ? SMS_REASONS[reason] : undefined;
  return ofSms ?? (reason && REASONS[reason]);
}

/** Whether somebody has to call, because a message did not do it. */
export function needsCall({ status, reason }: Pick<CustomerMessage, 'status' | 'reason'>): boolean {
  return (
    status === 'UNKNOWN' ||
    status === 'FAILED' ||
    (status === 'SKIPPED' && reason !== 'CHANGED' && reason !== 'STOPPED')
  );
}
