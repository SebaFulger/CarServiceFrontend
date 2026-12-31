import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { formatPlate } from './format-plate';

@Component({
  selector: 'app-plate',
  template: '{{ shown() }}',
  styleUrl: './plate.css',
  host: { class: 'numeric', '[class.large]': 'large()', '[class.small]': 'small()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Plate {
  /** The number as the API stores it, for example CJ12STF. */
  readonly number = input.required<string>();
  readonly large = input(false);
  /** Where many stand close together, as in a calendar. */
  readonly small = input(false);

  protected readonly shown = computed(() => formatPlate(this.number()));
}
