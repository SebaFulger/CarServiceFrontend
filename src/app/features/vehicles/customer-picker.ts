import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { NG_VALIDATORS, NG_VALUE_ACCESSOR, ValidationErrors, Validator } from '@angular/forms';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';
import { CustomersApi } from '../../core/api/customers-api';
import { listLoader } from '../../core/api/loader';
import { Customer, CustomerSummary } from '../../core/api/models';
import { Combobox } from '../../shared/combobox/combobox';
import { FieldControl } from '../../shared/forms/field-control';
import { toLine } from '../../shared/forms/validators';

/** Finds a customer by name or phone, newest first. The last option is always to add a new one. */
@Component({
  selector: 'app-customer-picker',
  imports: [FieldControl, IonIcon],
  templateUrl: './customer-picker.html',
  styleUrls: ['../../shared/combobox/combobox.css', './customer-picker.css'],
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: CustomerPicker, multi: true },
    { provide: NG_VALIDATORS, useExisting: CustomerPicker, multi: true },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerPicker extends Combobox<Customer, CustomerSummary> implements Validator {
  /** Someone new, with what has been typed of their name or phone number. */
  readonly added = output<string>();

  private readonly customersApi = inject(CustomersApi);

  protected readonly found = listLoader(this.query, (query) => this.customersApi.list(query));
  protected override readonly optionCount = computed(() => this.items().length + 1);
  protected readonly typed = computed(() => toLine(this.text()));

  constructor() {
    super();
    addIcons({ addOutline });
  }

  /** A name that nobody has chosen would otherwise be left out without a word. */
  validate(): ValidationErrors | null {
    return this.chosen() === null && this.typed() !== '' ? { INVALID_VALUE: true } : null;
  }

  protected override type(text: string): void {
    super.type(text);
    this.tellForm(null);
  }

  protected describe(count: number): string {
    return count === 0
      ? this.t('customerPicker.none')
      : this.t('picker.found', { found: this.texts.count('count.customers', count) });
  }

  protected take(index: number): void {
    const customer = this.items().at(index);
    if (customer === undefined) {
      this.added.emit(this.typed());
    } else {
      this.chooseFound(customer);
    }
  }

  protected chooseFound({ id, name, phone }: Customer): void {
    this.choose({ id, name, phone });
  }
}
