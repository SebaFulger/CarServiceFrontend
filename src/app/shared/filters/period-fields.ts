import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Texts } from '../../core/i18n/texts';
import { Period } from './period';

/** The first and the last day of a period. Either may be left out. */
@Component({
  selector: 'app-period-fields',
  template: `
    <label>
      <span>{{ t('filters.from') }}</span>
      <input
        #first
        class="control numeric"
        type="date"
        min="1900-01-01"
        max="9999-12-31"
        [value]="period().from ?? ''"
        (change)="chooseDay('from', first)"
      />
    </label>
    <label>
      <span>{{ t('filters.to') }}</span>
      <input
        #last
        class="control numeric"
        type="date"
        min="1900-01-01"
        max="9999-12-31"
        [value]="period().to ?? ''"
        (change)="chooseDay('to', last)"
      />
    </label>
  `,
  styleUrl: './period-fields.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PeriodFields {
  readonly period = input.required<Period>();
  readonly chosen = output<Period>();

  protected readonly t = inject(Texts).t;

  protected chooseDay(end: 'from' | 'to', box: HTMLInputElement): void {
    // While a year is being typed the date is complete, but in the year 2, 20 or 202.
    if (!box.validity.valid) {
      return;
    }
    const chosen: Period = { [end]: box.value || undefined };
    const { from, to } = { ...this.period(), ...chosen };
    // The day that was chosen last counts. The API refuses a period that ends before it starts.
    const crossed = from !== undefined && to !== undefined && from > to;
    this.chosen.emit({
      from: crossed && end === 'to' ? undefined : from,
      to: crossed && end === 'from' ? undefined : to,
    });
  }
}
