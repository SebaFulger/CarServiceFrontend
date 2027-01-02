import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, archiveOutline } from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';
import { Attempt } from '../../core/api/attempt';
import { CustomersApi } from '../../core/api/customers-api';
import { listLoader, loader } from '../../core/api/loader';
import { MessagesApi } from '../../core/api/messages-api';
import { Customer, MessageBarrier, VehicleQuery } from '../../core/api/models';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { PAGE_SIZE, pageIndex } from '../../core/layout/list-address';
import { Visits } from '../../core/layout/visits';
import { WaysBack } from '../../core/layout/ways-back';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { hasMobileNumber } from '../../shared/forms/phone-number';
import { ItemActions } from '../../shared/item-actions/item-actions';
import { ProblemMessage } from '../../shared/message/problem-message';
import { BARRIER_TEXTS } from '../../shared/messages/barrier-texts';
import { WaitingFate } from '../../shared/messages/message-words';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { Pager } from '../../shared/pager/pager';
import { ResultCount } from '../../shared/pager/result-count';
import { PhoneLink } from '../../shared/phone-link/phone-link';
import { VehicleRows } from '../../shared/vehicle-rows/vehicle-rows';
import { CHANNEL_TEXTS } from './channel-texts';
import { CustomerDownload } from './customer-download';
import { CustomerMessages } from './customer-messages';

/** The page has these in other words. */
const SAID_ELSEWHERE: readonly MessageBarrier[] = ['ARCHIVED', 'NO_CONSENT', 'STOPPED'];

/**
 * One customer and their cars. The name of the browser tab stays the general one, because browsers keep it in their
 * history.
 */
@Component({
  selector: 'app-customer-sheet',
  imports: [
    CustomerDownload,
    CustomerMessages,
    IonIcon,
    ItemActions,
    Notice,
    Page,
    Pager,
    PhoneLink,
    ProblemMessage,
    ResultCount,
    RouterLink,
    VehicleRows,
  ],
  templateUrl: './customer-sheet.html',
  styleUrl: './customer-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerSheet {
  readonly id = input.required<string>();
  /** The page of the cars, bound to the address. A company may have many. */
  readonly page = input<string>();

  protected readonly session = inject(Session);
  protected readonly formats = inject(Formats);
  protected readonly problemTexts = inject(ProblemTexts);
  protected readonly t = inject(Texts).t;
  private readonly customersApi = inject(CustomersApi);
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly messagesApi = inject(MessagesApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);
  private readonly waysBack = inject(WaysBack);

  protected readonly channelTexts = CHANNEL_TEXTS;
  /** The same customer stays on the screen while they are loaded again. */
  protected readonly customer = loader(
    this.id,
    (id) => this.customersApi.get(id),
    ({ id }) => id === this.id(),
  );
  protected readonly vehicles = listLoader(
    (): VehicleQuery => ({
      customerId: this.id(),
      sort: 'CREATED_AT',
      direction: 'DESC',
      page: pageIndex(this.page()),
      size: PAGE_SIZE,
    }),
    (query) => this.vehiclesApi.list(query),
  );
  /** Nobody brings in a car while they are in the archive. */
  protected readonly active = computed(() => {
    const customer = this.customer.data();
    return customer !== undefined && customer.archivedAt === undefined;
  });
  /** Asked for again with each change, such as another consent. */
  private readonly reach = loader(this.customer.data, ({ id }) => this.messagesApi.reach(id));
  /** Why they get nothing although they have agreed to it. Without their consent the lines above say it all. */
  protected readonly unreached = computed(() => {
    const barrier = this.reach.data()?.barrier;
    return barrier === undefined || SAID_ELSEWHERE.includes(barrier)
      ? undefined
      : this.t('customer.unreached', { why: this.t(BARRIER_TEXTS[barrier]) });
  });
  /** A message may be planned already. Whether it leaves depends on the same barrier, so without an answer nobody knows. */
  protected readonly fate = computed((): WaitingFate => {
    const reach = this.reach.data();
    if (reach === undefined) {
      return 'unknown';
    }
    return reach.barrier === undefined ? 'goes' : reach.barrier === 'PAUSED' ? 'paused' : 'barred';
  });
  /** Somebody who is noted as another customer has the same address, and wants no messages. */
  protected readonly addressStopped = computed(() => {
    const { smsConsentAt, emailConsentAt } = this.customer.data() ?? {};
    const since = this.reach.data()?.addressStoppedAt;
    return since === undefined || (smsConsentAt ?? emailConsentAt) === undefined
      ? undefined
      : this.t('customer.addressStopped', { day: this.formats.dayOf(since) });
  });
  /** They have agreed to SMS, and none can go to that number, although they may get emails. */
  protected readonly notMobile = computed(() => {
    const { smsConsentAt, phone } = this.customer.data() ?? {};
    return (
      smsConsentAt !== undefined &&
      phone !== undefined &&
      !hasMobileNumber(phone) &&
      this.reach.data()?.barrier !== 'NO_MOBILE_NUMBER'
    );
  });
  protected readonly change = new Attempt();

  protected readonly back = computed(
    () =>
      this.waysBack.toOverview() ?? {
        address: this.visits.lastAddressOf('/customers'),
        name: this.t('customers.title'),
      },
  );

  constructor() {
    addIcons({ addOutline, archiveOutline });
  }

  /** What the shop may send, and since when it may. */
  protected consentsOf(customer: Customer): string[] {
    const given: [TextKey, string | undefined][] = [
      ['customer.smsConsent', customer.smsConsentAt],
      ['customer.emailConsent', customer.emailConsentAt],
      ['customer.marketingConsent', customer.marketingConsentAt],
    ];
    return given.flatMap(([what, since]) =>
      since === undefined
        ? []
        : [this.t('customer.consentSince', { what: this.t(what), day: this.formats.dayOf(since) })],
    );
  }

  protected async archive({ id, name }: Customer): Promise<void> {
    await this.change.run(async () => {
      await firstValueFrom(this.customersApi.archive(id));
      this.customer.reload();
      // Not awaited, so that the way back is open at once.
      void this.overlays.notify(this.t('customer.archived', { name }));
    });
  }

  protected async restore({ id, name }: Customer): Promise<void> {
    await this.change.run(async () => {
      await firstValueFrom(this.customersApi.restore(id));
      this.customer.reload();
      void this.overlays.notify(this.t('customer.restored', { name }));
    });
  }
}
