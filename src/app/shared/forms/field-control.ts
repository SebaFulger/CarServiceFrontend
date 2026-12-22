import { DestroyRef, Directive, inject, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroupDirective, NgControl } from '@angular/forms';
import { merge } from 'rxjs';
import { Field } from './field';

/** Ties an input to the label and the error of its field. */
@Directive({
  selector: '[appControl]',
  host: {
    '[id]': 'field.id',
    '[attr.aria-describedby]': 'field.describedBy()',
    '[attr.aria-invalid]': 'field.error() ? true : null',
    '[attr.aria-required]': 'field.optional() ? null : true',
  },
})
export class FieldControl implements OnInit {
  protected readonly field = inject(Field);
  private readonly ngControl = inject(NgControl, { self: true });
  private readonly form = inject(FormGroupDirective);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const { control } = this.ngControl;
    if (control !== null) {
      merge(control.events, this.form.ngSubmit)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => {
          // Nobody is told off for a field they are still filling in or have not reached yet.
          const finished = (control.touched && control.dirty) || this.form.submitted;
          this.field.errors.set(finished ? control.errors : null);
        });
    }
  }
}
