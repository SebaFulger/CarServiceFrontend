import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** One choice out of a menu, or none of them. Belongs into `app-filters`. */
@Component({
  selector: 'app-select-filter',
  template: `
    <label>
      <span>{{ label() }}</span>
      <span class="select">
        <select class="control" #box (change)="chosen.emit(box.value || undefined)">
          <option value="" [selected]="!value()">{{ everything() }}</option>
          @for (option of options(); track option.id) {
            <option [value]="option.id" [selected]="option.id === value()">
              {{ option.name }}
            </option>
          }
        </select>
      </span>
    </label>
  `,
  host: { class: 'whole' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectFilter {
  readonly label = input.required<string>();
  /** The name of the choice that leaves nothing out. */
  readonly everything = input.required<string>();
  readonly options = input.required<readonly { readonly id: string; readonly name: string }[]>();
  readonly value = input<string>();
  readonly chosen = output<string | undefined>();
}
