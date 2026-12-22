import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { loader } from '../../core/api/loader';
import { Shop } from '../../core/api/models';
import { ShopApi } from '../../core/api/shop-api';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { Viewport } from '../../core/layout/viewport';
import { Session } from '../../core/session/session';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';

const FACTS = [
  { name: 'shop.name', field: 'name' },
  { name: 'shop.taxId', field: 'taxId' },
  { name: 'shop.phone', field: 'phone' },
  { name: 'shop.address', field: 'address' },
  { name: 'shop.city', field: 'city' },
  { name: 'shop.currency', field: 'currency' },
] as const satisfies readonly { readonly name: TextKey; readonly field: keyof Shop }[];

@Component({
  selector: 'app-shop-sheet',
  imports: [Page, ProblemMessage, RouterLink],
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
          @for (fact of facts; track fact.field) {
            <div>
              <dt>{{ t(fact.name) }}</dt>
              @if (shop.data(); as shop) {
                <dd [class.missing]="!shop[fact.field]">
                  {{ shop[fact.field] ?? t('shop.missing') }}
                </dd>
              } @else {
                <dd class="skeleton" aria-hidden="true"></dd>
              }
            </div>
          }
        </dl>
      }
    </app-page>
  `,
  styleUrl: './shop-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShopSheet {
  protected readonly session = inject(Session);
  protected readonly t = inject(Texts).t;
  private readonly shopApi = inject(ShopApi);
  private readonly wide = inject(Viewport).wide;

  protected readonly facts = FACTS;
  protected readonly shop = loader(
    () => 'shop',
    () => this.shopApi.get(),
  );
  /** Phones have no room for it in the menu, so there it opens from the account page. */
  protected readonly back = computed(() =>
    this.wide() ? undefined : { address: '/account', name: this.t('account.title') },
  );
}
