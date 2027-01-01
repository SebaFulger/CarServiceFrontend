import { Directive, ElementRef, inject } from '@angular/core';
import { AbstractControl, NG_VALIDATORS, ValidationErrors, Validator } from '@angular/forms';

/** The days that the API takes for anything but work, which cannot be in the future. */
const FIRST_DAY = '1950-01-01';
const LAST_DAY = '2100-12-31';

/** A date that may be left out. Half a date is a mistake, although the browser reports it as an empty one. */
@Directive({
  selector: 'input[type=date][appDay]',
  host: { min: FIRST_DAY, max: LAST_DAY },
  providers: [{ provide: NG_VALIDATORS, useExisting: DayControl, multi: true }],
})
export class DayControl implements Validator {
  private readonly input = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;

  validate({ value }: AbstractControl<string>): ValidationErrors | null {
    if (value === '') {
      return this.input.validity.badInput ? { INVALID_FORMAT: true } : null;
    }
    return value < FIRST_DAY || value > LAST_DAY ? { OUT_OF_RANGE: true } : null;
  }
}
