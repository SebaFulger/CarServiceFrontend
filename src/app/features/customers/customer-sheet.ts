import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { addIcons } from 'ionicons';
import { archiveOutline } from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';
import { Attempt } from '../../core/api/attempt';
import { CustomersApi } from '../../core/api/customers-api';
import { loader } from '../../core/api/loader';
import { Customer } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { ItemActions } from '../../shared/item-actions/item-actions';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { PhoneLink } from '../../shared/phone-link/phone-link';
import { CHANNEL_TEXTS } from './channel-texts';

/**
 * One customer. The name of the browser tab stays the general one, because browsers keep it in their
 * history.
 */
@Component({
  selector: 'app-customer-sheet',
  imports: [ItemActions, Notice, Page, PhoneLink, ProblemMessage],
  templateUrl: './customer-sheet.html',
  styleUrl: './customer-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerSheet {
  readonly id = input.required<string>();

  protected readonly session = inject(Session);
  protected readonly formats = inject(Formats);
  protected readonly problemTexts = inject(ProblemTexts);
  protected readonly t = inject(Texts).t;
  private readonly customersApi = inject(CustomersApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly channelTexts = CHANNEL_TEXTS;
  /** The same customer stays on the screen while they are loaded again. */
  protected readonly customer = loader(
    this.id,
    (id) => this.customersApi.get(id),
    ({ id }) => id === this.id(),
  );
  protected readonly change = new Attempt();

  protected readonly back = computed(() => ({
    address: this.visits.lastAddressOf('/customers'),
    name: this.t('customers.title'),
  }));

  constructor() {
    addIcons({ archiveOutline });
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
