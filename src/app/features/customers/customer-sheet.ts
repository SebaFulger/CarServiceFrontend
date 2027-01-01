import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, archiveOutline } from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';
import { Attempt } from '../../core/api/attempt';
import { CustomersApi } from '../../core/api/customers-api';
import { listLoader, loader } from '../../core/api/loader';
import { Customer, VehicleQuery } from '../../core/api/models';
import { ShopApi } from '../../core/api/shop-api';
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
import { isRomanianMobile } from '../../shared/forms/phone-number';
import { ItemActions } from '../../shared/item-actions/item-actions';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Barrier, BARRIER_TEXTS, reachOf } from '../../shared/messages/reach';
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
const SAID_ELSEWHERE: readonly Barrier[] = ['archived', 'noConsent', 'stopped'];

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
  private readonly shopApi = inject(ShopApi);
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
  private readonly settings = loader(
    () => 'settings',
    () => this.shopApi.settings(),
  );
  /** Why they get nothing although they have agreed to it. Without their consent the lines above say it all. */
  protected readonly unreached = computed(() => {
    const [customer, settings] = [this.customer.data(), this.settings.data()];
    const barrier = customer && settings && reachOf(customer, settings).barrier;
    return barrier === undefined || SAID_ELSEWHERE.includes(barrier)
      ? undefined
      : this.t('customer.unreached', { why: this.t(BARRIER_TEXTS[barrier]) });
  });
  /** They have agreed to SMS, and none can go to that number. Also if they get emails meanwhile. */
  protected readonly notMobile = computed(() => {
    const { smsConsentAt, phone } = this.customer.data() ?? {};
    return smsConsentAt !== undefined && phone !== undefined && !isRomanianMobile(phone);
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
