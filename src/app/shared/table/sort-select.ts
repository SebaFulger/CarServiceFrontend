import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowDownOutline, arrowUpOutline } from 'ionicons/icons';
import { Texts } from '../../core/i18n/texts';
import { Sorting, SortOptions } from './sorting';

/**
 * Sorts a list on a phone, where there are no column headings to tap. A menu does not report the same
 * choice twice, so turning the order around takes a button of its own.
 */
@Component({
  selector: 'app-sort-select',
  imports: [IonIcon],
  template: `
    <label>
      <span [class.visually-hidden]="labelHidden()">{{ t('sorting.label') }}</span>
      <span class="select">
        <select class="control" #box (change)="sorted.emit(keys()[box.selectedIndex])">
          @for (key of keys(); track key) {
            <option [value]="key" [selected]="key === current().sort">
              {{ t(options()[key].text) }}
            </option>
          }
        </select>
      </span>
    </label>
    <button
      class="icon-button"
      type="button"
      [attr.aria-label]="t(ascending() ? 'sorting.ascending' : 'sorting.descending')"
      (click)="sorted.emit(current().sort)"
    >
      <ion-icon
        [name]="ascending() ? 'arrow-up-outline' : 'arrow-down-outline'"
        aria-hidden="true"
      />
    </button>
  `,
  styleUrl: './sort-select.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SortSelect<Key extends string> {
  readonly options = input.required<SortOptions<Key>>();
  readonly current = input.required<Sorting<Key>>();
  /** For a list with other controls in the same row. */
  readonly labelHidden = input(false);
  readonly sorted = output<Key>();

  protected readonly t = inject(Texts).t;
  protected readonly keys = computed(() => Object.keys(this.options()) as Key[]);
  protected readonly ascending = computed(() => this.current().direction === 'ASC');

  constructor() {
    addIcons({ arrowDownOutline, arrowUpOutline });
  }
}
