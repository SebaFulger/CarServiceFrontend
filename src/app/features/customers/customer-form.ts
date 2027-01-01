import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { CustomersApi } from '../../core/api/customers-api';
import { loader } from '../../core/api/loader';
import { ContactChannel, CreateCustomerRequest } from '../../core/api/models';
import { Repeatable } from '../../core/api/request-key';
import { Formats } from '../../core/i18n/formats';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { FormSkeleton } from '../../shared/forms/form-skeleton';
import { isRomanianMobile, isSamePhone } from '../../shared/forms/phone-number';
import { SaveForm } from '../../shared/forms/save-form';
import {
  email,
  maxLength,
  maxTextLength,
  phone,
  required,
  toLine,
  toOptionalLine,
} from '../../shared/forms/validators';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { CHANNEL_TEXTS } from './channel-texts';

/** What a customer can agree to, each on its own. */
const CONSENTS = [
  { name: 'smsConsent', text: 'customer.smsConsent', about: 'customerForm.messagesAbout' },
  { name: 'emailConsent', text: 'customer.emailConsent', about: 'customerForm.messagesAbout' },
  {
    name: 'marketingConsent',
    text: 'customer.marketingConsent',
    about: 'customerForm.marketingAbout',
  },
] as const satisfies readonly { name: string; text: TextKey; about: TextKey }[];

/** What is given for one address, and what is said when that has changed. */
const ASKS_AGAIN = {
  smsConsent: 'customerForm.phoneChanged',
  emailConsent: 'customerForm.emailChanged',
} as const satisfies Partial<Record<(typeof CONSENTS)[number]['name'], TextKey>>;

type AddressConsent = keyof typeof ASKS_AGAIN;

/** Adds a customer, or changes the one in the address. */
@Component({
  selector: 'app-customer-form',
  imports: [
    Field,
    FieldControl,
    FormActions,
    FormSkeleton,
    Page,
    ProblemMessage,
    ReactiveFormsModule,
    RouterLink,
    SaveForm,
  ],
  templateUrl: './customer-form.html',
  styleUrl: './customer-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerForm {
  /** Left out for a new customer. */
  readonly id = input<string>();

  protected readonly t = inject(Texts).t;
  protected readonly formats = inject(Formats);
  private readonly customersApi = inject(CustomersApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly consents = CONSENTS;
  protected readonly channels = Object.keys(CHANNEL_TEXTS) as ContactChannel[];
  protected readonly channelTexts = CHANNEL_TEXTS;
  protected readonly phoneMessages: FieldMessages = { INVALID_FORMAT: 'field.phone' };
  protected readonly emailMessages: FieldMessages = { INVALID_FORMAT: 'field.email' };
  private readonly builder = inject(NonNullableFormBuilder);
  protected readonly form = this.builder.group({
    name: ['', [required, maxLength(120)]],
    phone: ['', phone],
    email: ['', [maxLength(254), email]],
    address: ['', maxLength(200)],
    preferredChannel: this.builder.control<ContactChannel | ''>(''),
    notes: ['', maxTextLength(2000)],
    smsConsent: false,
    emailConsent: false,
    marketingConsent: false,
  });

  /** What was typed the last time that somebody left the field. */
  private readonly phone = signal('');
  protected readonly phoneHint = computed(() => {
    const phone = this.phone();
    return phone.trim() === '' || isRomanianMobile(phone)
      ? undefined
      : this.t('customer.notMobile');
  });
  /** Ticks that were taken away, because they belong to an address that is not there any more, as they were before. */
  private readonly taken = signal<Partial<Record<AddressConsent, boolean>>>({});
  protected readonly asksAgain = computed(() =>
    (Object.keys(ASKS_AGAIN) as AddressConsent[])
      .filter((name) => this.taken()[name] === true)
      .map((name) => this.t(ASKS_AGAIN[name])),
  );

  protected readonly customer = loader(this.id, (id) => this.customersApi.get(id));

  protected readonly back = computed(() => {
    const id = this.id();
    return id === undefined
      ? { address: this.visits.lastAddressOf('/customers'), name: this.t('customers.title') }
      : { address: `/customers/${id}`, name: this.t('customer.title') };
  });

  private readonly creation = new Repeatable<CreateCustomerRequest>();

  constructor() {
    inject(UnsavedChanges).watch(this.form);
    effect(() => {
      const customer = this.customer.data();
      if (customer !== undefined) {
        this.taken.set({});
        this.form.reset({
          ...customer,
          smsConsent: customer.smsConsentAt !== undefined,
          emailConsent: customer.emailConsentAt !== undefined,
          marketingConsent: customer.marketingConsentAt !== undefined,
        });
        this.phone.set(customer.phone ?? '');
      }
    });
  }

  protected phoneTyped(): void {
    const phone = this.form.controls.phone.value;
    this.phone.set(phone);
    this.followAddress('smsConsent', isSamePhone(phone, this.customer.data()?.phone ?? ''));
  }

  protected emailTyped(): void {
    const email = toLine(this.form.controls.email.value);
    this.followAddress('emailConsent', email === (this.customer.data()?.email ?? ''));
  }

  protected readonly save: Work = async (stillOpen) => {
    const customer = this.customer.data();
    const request = this.request();
    const saved = await (customer === undefined
      ? this.creation.send(request, (body, key) => this.customersApi.create(body, key))
      : firstValueFrom(
          this.customersApi.update(customer.id, { ...request, version: customer.version }),
        ));
    this.form.markAsPristine();
    if (stillOpen()) {
      await this.visits.returnTo(`/customers/${saved.id}`, { replaceUrl: true });
    } else {
      // Those who stay see it on the page of the customer.
      await this.overlays.notify(this.t('customerForm.saved', { name: saved.name }));
    }
  };

  /**
   * A consent was given for the address that was there. With another one the server would take a tick for a new consent,
   * so somebody has to set it again. With the old address back, it is as it was.
   */
  private followAddress(name: AddressConsent, isSame: boolean): void {
    const before = this.taken()[name];
    if (this.customer.data() === undefined || isSame === (before === undefined)) {
      return;
    }
    const box = this.form.controls[name];
    this.taken.update((taken) => ({ ...taken, [name]: isSame ? undefined : box.value }));
    box.setValue(before ?? false);
  }

  private request(): CreateCustomerRequest {
    const { smsConsent, emailConsent, marketingConsent, ...typed } = this.form.getRawValue();
    return {
      name: toLine(typed.name),
      phone: toOptionalLine(typed.phone),
      email: toOptionalLine(typed.email),
      address: toOptionalLine(typed.address),
      preferredChannel: typed.preferredChannel || undefined,
      notes: typed.notes.trim() || undefined,
      smsConsent,
      emailConsent,
      marketingConsent,
    };
  }
}
