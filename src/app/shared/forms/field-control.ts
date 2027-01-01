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

/** Marks what holds the radio buttons of a field. It takes the focus when none of them has been chosen. */
@Directive({
  selector: '[appControlGroup]',
  host: {
    role: 'radiogroup',
    tabindex: '-1',
    '[id]': 'field.id',
    '[attr.aria-labelledby]': 'field.labelId',
    '[attr.aria-describedby]': 'field.describedBy()',
    '[attr.aria-invalid]': 'field.error() ? true : null',
    '[attr.aria-required]': 'field.optional() ? null : true',
  },
})
export class FieldControlGroup {
  protected readonly field = inject(Field);
}
