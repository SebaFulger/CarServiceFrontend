import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { loader } from '../../core/api/loader';
import { ShopApi } from '../../core/api/shop-api';
import { Formats } from '../../core/i18n/formats';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { Viewport } from '../../core/layout/viewport';
import { Session } from '../../core/session/session';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { ShopLogo } from './shop-logo';
import { CURRENCY_TEXTS, LANGUAGE_TEXTS } from './shop-texts';

@Component({
  selector: 'app-shop-sheet',
  imports: [Page, ProblemMessage, RouterLink, ShopLogo],
  template: `
    <ng-template #edit>
      <a class="button" routerLink="/shop/edit">{{ t('shop.edit') }}</a>
    </ng-template>

    <app-page
      [heading]="t('shop.title')"
      [back]="back()"
      [action]="session.isOwner() && !shop.problem() ? edit : undefined"
    >
      @if (shop.problem(); as problem) {
        <app-problem-message [problem]="problem" (retry)="shop.reload()" />
      } @else {
        <p class="visually-hidden" role="status">
          {{ shop.data() ? '' : t('action.loading') }}
        </p>
        <dl class="facts numeric">
          @for (fact of facts(); track fact.name) {
            <div>
              <dt>{{ t(fact.name) }}</dt>
              @if (shop.data()) {
                <dd [class.missing]="!fact.value">{{ fact.value ?? t('shop.missing') }}</dd>
              } @else {
                <dd class="skeleton" aria-hidden="true"></dd>
              }
            </div>
          }
          @if (shop.data(); as shop) {
            <div class="logo">
              <dt>{{ t('shop.logo') }}</dt>
              <dd><app-shop-logo [shop]="shop" (changed)="reload()" /></dd>
            </div>
          }
        </dl>
        @if (session.isOwner()) {
          <a class="link more" routerLink="/shop/settings">{{ t('hours.title') }}</a>
          <a class="link more" routerLink="/exports">{{ t('exports.title') }}</a>
          <p class="closing">
            {{ t('shop.closeAbout') }}
            <a class="link" routerLink="/shop/close">{{ t('closing.title') }}</a>
          </p>
        }
      }
    </app-page>
  `,
  styleUrl: './shop-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShopSheet {
  protected readonly session = inject(Session);
  protected readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);
  private readonly shopApi = inject(ShopApi);
  private readonly wide = inject(Viewport).wide;

  /** What is known stays while it is asked for again, because only the logo has changed. */
  protected readonly shop = loader(
    () => 'shop',
    () => this.shopApi.get(),
    () => true,
  );
  protected readonly facts = computed((): { name: TextKey; value: string | undefined }[] => {
    const shop = this.shop.data();
    const rate = shop?.labourRate;
    return [
      { name: 'shop.name', value: shop?.name },
      { name: 'shop.taxId', value: shop?.taxId },
      { name: 'shop.phone', value: shop?.phone },
      { name: 'shop.email', value: shop?.email },
      { name: 'shop.website', value: shop?.website },
      { name: 'shop.address', value: shop?.address },
      { name: 'shop.city', value: shop?.city },
      { name: 'shop.currency', value: shop && this.t(CURRENCY_TEXTS[shop.currency]) },
      { name: 'shop.labourRate', value: rate === undefined ? rate : this.formats.money(rate) },
      { name: 'shop.language', value: shop && this.t(LANGUAGE_TEXTS[shop.language]) },
      { name: 'shop.reportFooter', value: shop?.reportFooter },
    ];
  });
  protected reload(): void {
    this.shop.reload();
  }

  /** Phones have no room for it in the menu, so there it opens from the account page. */
  protected readonly back = computed(() =>
    this.wide() ? undefined : { address: '/account', name: this.t('account.title') },
  );
}
