import { Directive, ElementRef, inject } from '@angular/core';
import { AbstractControl, NG_VALIDATORS, ValidationErrors, Validator } from '@angular/forms';

/**
 * A time on the clock of the shop, such as `10:00`. The browser shows it as its own language does and always hands it over
 * like this. Half a time is a mistake, although the browser reports it as an empty one.
 */
@Directive({
  selector: 'input[type=time][appTime]',
  // With the arrow keys nobody wants to go through every minute. Any other minute can still be typed.
  host: { step: '300' },
  providers: [{ provide: NG_VALIDATORS, useExisting: TimeControl, multi: true }],
})
export class TimeControl implements Validator {
  private readonly input = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;

  validate({ value }: AbstractControl<string>): ValidationErrors | null {
    return value === '' && this.input.validity.badInput ? { INVALID_FORMAT: true } : null;
  }
}
