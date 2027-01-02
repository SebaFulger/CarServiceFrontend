import { Injectable } from '@angular/core';
import { AbstractControl } from '@angular/forms';

interface ShownField {
  isFor(control: AbstractControl): boolean;
}

/**
 * The fields that a form shows at the moment. They register here, because a query of the form would not
 * find those inside the components it is made of.
 */
@Injectable()
export class FormFields {
  private readonly fields = new Set<ShownField>();

  add(field: ShownField): void {
    this.fields.add(field);
  }

  remove(field: ShownField): void {
    this.fields.delete(field);
  }

  isShown(control: AbstractControl): boolean {
    return [...this.fields].some((field) => field.isFor(control));
  }
}
