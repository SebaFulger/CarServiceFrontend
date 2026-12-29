import { inject, signal } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ValidationErrors } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { CustomersApi } from '../../core/api/customers-api';
import { CreateCustomerRequest, CustomerSummary } from '../../core/api/models';
import { isOutcomeUnknown, toProblem } from '../../core/api/problem';
import { maxLength, phone, required, toLine, toOptionalLine } from '../../shared/forms/validators';

/** Someone from the list, someone new, or nobody. */
type Kind = 'listed' | 'new' | 'none';

/**
 * Whose car it is, as a part of a larger form: someone from the list, or a new customer of whom it only
 * asks the name and phone number. Create it where `inject` works, and add its controls to the form.
 */
export class CustomerChoice {
  private readonly customersApi = inject(CustomersApi);
  private readonly builder = inject(NonNullableFormBuilder);

  /** The last two are named as in the request for a new customer, so that its mistakes find them. */
  readonly controls = {
    customer: this.builder.control<CustomerSummary | null>(null),
    name: this.builder.control('', [required, maxLength(120)]),
    phone: this.builder.control('', phone),
  };
  private readonly shown = signal<Kind>('listed');
  /** What there is to fill in at the moment. */
  readonly kind = this.shown.asReadonly();
  /** The answer to the last attempt got lost, so the customer may exist by now. */
  private maybeSaved = false;

  /** @param rule What else is wrong with who was chosen from the list, or with nobody. */
  constructor(rule: (chosen: CustomerSummary | null) => ValidationErrors | null = () => null) {
    this.controls.customer.addValidators(({ value }: AbstractControl<CustomerSummary | null>) =>
      rule(value),
    );
    this.pick();
  }

  /** The car has no customer, or nobody knows who it is. */
  skip(): void {
    this.show('none');
  }

  /** @param typed What someone has searched for so far: a name, or a phone number. */
  add(typed: string): void {
    const { name, phone } = this.controls;
    if (typed !== '') {
      const target = /\p{L}/u.test(typed) ? name : phone;
      target.setValue(typed);
      target.markAsDirty();
    }
    this.show('new');
  }

  /** Back to the list. What was typed about someone new waits, in case they are not there after all. */
  pick(): void {
    this.show('listed');
  }

  /**
   * Resolves to the id of the customer, if there is one. Someone new is saved first and from then on
   * chosen, so if the car is refused, the next attempt does not add them again.
   */
  async save(): Promise<string | undefined> {
    const { customer, name, phone } = this.controls;
    if (this.kind() !== 'new') {
      return this.kind() === 'none' ? undefined : customer.value?.id;
    }
    const request = {
      name: toLine(name.value),
      phone: toOptionalLine(phone.value),
      smsConsent: false,
      emailConsent: false,
      marketingConsent: false,
    };
    const saved = (await this.findAgain(request)) ?? (await this.create(request));
    customer.setValue({ id: saved.id, name: saved.name, phone: saved.phone });
    this.pick();
    return saved.id;
  }

  /** What is not shown must not stop the form, so it is switched off. */
  private show(kind: Kind): void {
    const { customer, name, phone } = this.controls;
    const fields: Record<Kind, readonly AbstractControl[]> = {
      listed: [customer],
      new: [name, phone],
      none: [],
    };
    for (const control of [customer, name, phone]) {
      if (fields[kind].includes(control)) {
        control.enable();
      } else {
        control.disable();
      }
    }
    this.shown.set(kind);
  }

  private async create(request: CreateCustomerRequest): Promise<CustomerSummary> {
    try {
      return await firstValueFrom(this.customersApi.create(request));
    } catch (error) {
      this.maybeSaved = isOutcomeUnknown(toProblem(error));
      throw error;
    }
  }

  /** Whoever the last attempt has added has the same name and phone, and no car yet. */
  private async findAgain({
    name,
    phone,
  }: CreateCustomerRequest): Promise<CustomerSummary | undefined> {
    if (!this.maybeSaved) {
      return undefined;
    }
    const { items } = await firstValueFrom(
      this.customersApi.list({
        q: name.slice(0, 100),
        archived: false,
        sort: 'CREATED_AT',
        direction: 'DESC',
        page: 0,
        size: 20,
      }),
    );
    return items.find(
      (found) => found.name === name && found.phone === phone && found.vehicleCount === 0,
    );
  }
}
