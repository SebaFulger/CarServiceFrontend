import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { FormControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MaintenanceInterval } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { Field, FieldMessages } from './field';
import { FieldControl } from './field-control';
import { readKilometres, tidy, valueOf } from './numbers';
import { lineRule } from './validators';

interface IntervalControls {
  readonly intervalKm: FormControl<string>;
  readonly intervalMonths: FormControl<string>;
}

/** Create them where `inject` works, and spread them into the form or into a group of it. */
export function intervalControls(): IntervalControls {
  const builder = inject(NonNullableFormBuilder);
  return {
    intervalKm: builder.control('', between(500, 500_000)),
    intervalMonths: builder.control('', between(1, 240)),
  };
}

/** For a form that has been checked. An empty field is left out. */
export function readInterval(
  typed: Record<keyof MaintenanceInterval, string>,
): MaintenanceInterval {
  const read = (text: string) => (text.trim() === '' ? undefined : valueOf(readKilometres(text)));
  return { intervalKm: read(typed.intervalKm), intervalMonths: read(typed.intervalMonths) };
}

/** How the fields say it. */
export function writeInterval(
  { intervalKm, intervalMonths }: MaintenanceInterval,
  formats: Formats,
): Record<keyof MaintenanceInterval, string> {
  const write = (value: number | undefined) => (value === undefined ? '' : formats.whole(value));
  return { intervalKm: write(intervalKm), intervalMonths: write(intervalMonths) };
}

/** After how many kilometres and months some work comes back. Each may be left out. */
@Component({
  selector: 'app-interval-fields',
  imports: [Field, FieldControl, ReactiveFormsModule],
  template: `
    <app-field [label]="t('interval.distance')" [optional]="true" [messages]="distanceMessages">
      <input
        class="control numeric"
        type="text"
        inputmode="numeric"
        [formControl]="controls().intervalKm"
        appControl
        autocomplete="off"
        (blur)="tidyUp(controls().intervalKm)"
      />
    </app-field>
    <app-field [label]="t('interval.time')" [optional]="true" [messages]="timeMessages">
      <input
        class="control numeric"
        type="text"
        inputmode="numeric"
        [formControl]="controls().intervalMonths"
        appControl
        autocomplete="off"
        (blur)="tidyUp(controls().intervalMonths)"
      />
    </app-field>
  `,
  styleUrl: './interval-fields.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IntervalFields {
  readonly controls = input.required<IntervalControls>();

  protected readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);

  protected readonly distanceMessages: FieldMessages = {
    REQUIRED: 'interval.missing',
    INVALID_FORMAT: 'workForm.mileageFormat',
    OUT_OF_RANGE: 'interval.distanceRange',
  };
  protected readonly timeMessages: FieldMessages = {
    INVALID_FORMAT: 'workForm.mileageFormat',
    OUT_OF_RANGE: 'interval.timeRange',
  };

  protected tidyUp(control: FormControl<string>): void {
    tidy(control, readKilometres(control.value), (value) => this.formats.whole(value));
  }
}

function between(least: number, most: number) {
  return lineRule((line) => {
    const reading = readKilometres(line);
    if ('error' in reading) {
      return { [reading.error]: true };
    }
    return reading.value < least || reading.value > most ? { OUT_OF_RANGE: true } : null;
  });
}
