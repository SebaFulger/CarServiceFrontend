import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline, chevronForwardOutline } from 'ionicons/icons';
import { CountKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { ListAddress } from '../../core/layout/list-address';
import { PageInfo } from './page-info';

/** Turns the pages of a list. The page is kept in the address, as `page`. */
@Component({
  selector: 'app-pager',
  imports: [IonIcon],
  template: `
    <p class="numeric">{{ range() }}</p>
    @if (page().totalPages > 1) {
      <button
        class="icon-button"
        type="button"
        [attr.aria-label]="t('pager.previous')"
        [attr.aria-disabled]="first() || null"
        (click)="step(-1)"
      >
        <ion-icon name="chevron-back-outline" aria-hidden="true" />
      </button>
      <button
        class="icon-button"
        type="button"
        [attr.aria-label]="t('pager.next')"
        [attr.aria-disabled]="last() || null"
        (click)="step(1)"
      >
        <ion-icon name="chevron-forward-outline" aria-hidden="true" />
      </button>
    }
  `,
  styleUrl: './pager.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Pager {
  readonly page = input.required<PageInfo>();
  /** What is being counted. */
  readonly noun = input.required<CountKey>();

  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly listAddress = inject(ListAddress);

  protected readonly first = computed(() => this.page().page === 0);
  protected readonly last = computed(() => this.page().page + 1 >= this.page().totalPages);
  protected readonly range = computed(() => {
    const { items, page, size, totalItems, totalPages } = this.page();
    const total = this.texts.count(this.noun(), totalItems);
    const from = page * size + 1;
    return totalPages > 1
      ? this.t('pager.range', { from, to: from + items.length - 1, total })
      : total;
  });

  constructor() {
    addIcons({ chevronBackOutline, chevronForwardOutline });
    effect(() => {
      // The only item of the last page may have been deleted, or the address may be an old one.
      const { items, totalPages } = this.page();
      if (items.length === 0 && totalPages > 0) {
        this.listAddress.turnTo(totalPages - 1, { replaceUrl: true });
      }
    });
  }

  protected step(by: 1 | -1): void {
    // The buttons stay focusable at both ends, so a keyboard user does not lose their place.
    if (!(by === 1 ? this.last() : this.first())) {
      this.listAddress.turnTo(this.page().page + by);
    }
  }
}
