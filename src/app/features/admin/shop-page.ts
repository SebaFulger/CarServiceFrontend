import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { loader } from '../../core/api/loader';
import { ShopState } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { Visits } from '../../core/layout/visits';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { AdminClient } from './admin-client';
import { ShopStep, Step } from './shop-step';
import { STATE_TEXTS } from './state-texts';

/** What can be done about the access to a shop in each state. */
const ACCESS: Record<ShopState, Step> = {
  ACTIVE: {
    about: 'access',
    title: 'admin.suspend',
    meaning: 'admin.suspendAbout',
    button: 'admin.suspend',
    done: 'admin.suspendDone',
    takes: true,
    send: (client, id, body) => client.suspend(id, body),
  },
  SUSPENDED: {
    about: 'access',
    title: 'admin.reopen',
    meaning: 'admin.reopenAbout',
    button: 'admin.reopen',
    done: 'admin.reopenDone',
    takes: false,
    send: (client, id, body) => client.reactivate(id, body),
  },
  CLOSED: {
    about: 'access',
    title: 'admin.reopenClosed',
    meaning: 'admin.reopenClosedAbout',
    button: 'admin.reopenClosed',
    done: 'admin.reopenDone',
    takes: false,
    send: (client, id, body) => client.reactivate(id, body),
  },
};

const BLOCK: Step = {
  about: 'messages',
  title: 'admin.block',
  meaning: 'admin.blockAbout',
  button: 'admin.block',
  done: 'admin.blockDone',
  takes: true,
  send: (client, id, body) => client.blockMessages(id, body),
};

const ALLOW: Step = {
  about: 'messages',
  title: 'admin.allow',
  meaning: 'admin.allowAbout',
  button: 'admin.allow',
  done: 'admin.allowDone',
  takes: false,
  send: (client, id, body) => client.allowMessages(id, body),
};

interface Fact {
  readonly name: TextKey;
  /** Not known yet, if it is missing. */
  readonly value: string | undefined;
}

/** One shop as far as an admin may know it, and what they can do: lock it out or let it back in, and the same for its messages. */
@Component({
  selector: 'app-shop-page',
  imports: [NgTemplateOutlet, Page, ProblemMessage, ShopStep],
  templateUrl: './shop-page.html',
  styleUrl: './shop-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShopPage {
  readonly id = input.required<string>();

  private readonly formats = inject(Formats);
  protected readonly t = inject(Texts).t;
  private readonly client = inject(AdminClient);
  private readonly visits = inject(Visits);

  protected readonly loaded = loader(this.id, (id) => this.client.shop(id));
  protected readonly shop = linkedSignal(() => this.loaded.data());
  protected readonly access = computed(() => ACCESS[this.shop()?.state ?? 'ACTIVE']);
  protected readonly messages = computed(() =>
    this.shop()?.messagesBlockedAt === undefined ? BLOCK : ALLOW,
  );
  protected readonly facts = computed((): Fact[] => {
    const shop = this.shop();
    const { formats, t } = this;
    return [
      { name: 'admin.state', value: shop && t(STATE_TEXTS[shop.state]) },
      { name: 'admin.created', value: shop && formats.dayOf(shop.createdAt) },
      ...(shop?.closedAt
        ? [{ name: 'admin.closedAt' as const, value: formats.dayOf(shop.closedAt) }]
        : []),
      {
        name: 'admin.lastSignIn',
        value:
          shop &&
          (shop.lastSignInAt ? formats.dayOf(shop.lastSignInAt) : t('admin.lastSignInUnknown')),
      },
      { name: 'admin.users', value: shop && formats.whole(shop.users) },
      { name: 'admin.customers', value: shop && formats.whole(shop.customers) },
      { name: 'admin.vehicles', value: shop && formats.whole(shop.vehicles) },
      { name: 'admin.jobs', value: shop && formats.whole(shop.serviceRecords) },
      { name: 'admin.files', value: shop && formats.fileSize(shop.storedBytes) },
    ];
  });
  /** Of the last 30 days. Many refused addresses, or many people who say no, are how a shop shows that it writes to strangers. */
  protected readonly messageFacts = computed((): Fact[] => {
    const shop = this.shop();
    const { formats } = this;
    return [
      ...(shop?.messagesBlockedAt
        ? [{ name: 'admin.blockedAt' as const, value: formats.dayOf(shop.messagesBlockedAt) }]
        : []),
      { name: 'admin.sent', value: shop && formats.whole(shop.messagesSentLast30Days) },
      { name: 'admin.sms', value: shop && formats.whole(shop.smsLast30Days) },
      { name: 'admin.refused', value: shop && formats.whole(shop.messagesRefusedLast30Days) },
      { name: 'admin.stopped', value: shop && formats.whole(shop.customersStoppedLast30Days) },
    ];
  });
  protected readonly back = computed(() => ({
    address: this.visits.lastAddressOf('/admin'),
    name: this.t('admin.shops'),
  }));
}
