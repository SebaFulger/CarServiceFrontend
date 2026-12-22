import { Directive, inject } from '@angular/core';
import { Field } from './field';

/** Marks the element that takes the focus and ties it to the label, the hint and the error of its field. */
@Directive({
  selector: '[appControl]',
  host: {
    '[id]': 'field.id',
    '[attr.aria-describedby]': 'field.describedBy()',
    '[attr.aria-invalid]': 'field.error() ? true : null',
    '[attr.aria-required]': 'field.optional() ? null : true',
  },
})
export class FieldControl {
  protected readonly field = inject(Field);
}
