import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowDownOutline, arrowUpOutline } from 'ionicons/icons';
import { Sorting } from './sorting';

/** A column heading that sorts the table. */
@Component({
  // A table row may only contain cells, so this has to be an attribute of one.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'th[appSortHeader]',
  imports: [IonIcon],
  template: `
    <button type="button" (click)="sorted.emit(appSortHeader())">
      <ng-content />
      @if (direction(); as direction) {
        <ion-icon
          [name]="direction === 'ASC' ? 'arrow-up-outline' : 'arrow-down-outline'"
          aria-hidden="true"
        />
      }
    </button>
  `,
  styleUrl: './sort-header.css',
  host: { scope: 'col', '[attr.aria-sort]': 'ariaSort()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SortHeader<Key extends string> {
  readonly appSortHeader = input.required<Key>();
  readonly current = input.required<Sorting<Key>>();
  readonly sorted = output<Key>();

  protected readonly direction = computed(() =>
    this.current().sort === this.appSortHeader() ? this.current().direction : undefined,
  );
  protected readonly ariaSort = computed(
    () => this.direction() && (this.direction() === 'ASC' ? 'ascending' : 'descending'),
  );

  constructor() {
    addIcons({ arrowDownOutline, arrowUpOutline });
  }
}
