import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  viewChild,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { Texts } from '../../core/i18n/texts';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { CustomerChoice } from './customer-choice';
import { CustomerPicker } from './customer-picker';

/** The fields of a `CustomerChoice`. */
@Component({
  selector: 'app-customer-fields',
  imports: [CustomerPicker, Field, FieldControl, ReactiveFormsModule],
  template: `
    @let controls = choice().controls;
    @if (choice().kind() === 'new') {
      <app-field [label]="t('customerForm.name')">
        <input
          #name
          class="control"
          type="text"
          [formControl]="controls.name"
          appControl
          autocomplete="off"
          autocapitalize="words"
        />
      </app-field>
      <app-field [label]="t('customer.phone')" [optional]="true" [messages]="phoneMessages">
        <input
          #phone
          class="control numeric"
          type="tel"
          [formControl]="controls.phone"
          appControl
          autocomplete="off"
        />
      </app-field>
      <button class="link" type="button" (click)="pick()">
        {{ t('customerPicker.fromList') }}
      </button>
    } @else {
      <app-field [label]="label()" [optional]="optional()" [messages]="pickerMessages">
        <app-customer-picker [formControl]="controls.customer" (added)="add($event)" />
      </app-field>
    }
  `,
  styleUrl: './customer-fields.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerFields {
  readonly choice = input.required<CustomerChoice>();
  readonly label = input.required<string>();
  readonly optional = input(false);

  protected readonly t = inject(Texts).t;
  private readonly injector = inject(Injector);
  private readonly name = viewChild<ElementRef<HTMLInputElement>>('name');
  private readonly phone = viewChild<ElementRef<HTMLInputElement>>('phone');
  private readonly picker = viewChild(CustomerPicker);

  protected readonly phoneMessages: FieldMessages = { INVALID_FORMAT: 'field.phone' };
  protected readonly pickerMessages: FieldMessages = {
    REQUIRED: 'customerPicker.missing',
    INVALID_VALUE: 'customerPicker.missing',
    TAKEN: 'owner.same',
  };

  /** Goes on with the first field that is still empty. */
  protected add(typed: string): void {
    this.choice().add(typed);
    const next = this.choice().controls.name.value === '' ? this.name : this.phone;
    afterNextRender(() => next()?.nativeElement.focus(), { injector: this.injector });
  }

  protected pick(): void {
    this.choice().pick();
    afterNextRender(() => this.picker()?.focus(), { injector: this.injector });
  }
}
