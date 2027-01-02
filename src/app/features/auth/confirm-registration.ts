import { ChangeDetectionStrategy, Component, inject, linkedSignal } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AuthApi } from '../../core/api/auth-api';
import { RegistrationPreview } from '../../core/api/models';
import { Language } from '../../core/i18n/language';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { EmailLink } from '../../core/session/email-link';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { SaveForm } from '../../shared/forms/save-form';
import { maxLength, newPassword, required, toLine } from '../../shared/forms/validators';
import { LegalLinks } from '../../shared/legal/legal-links';
import { PublicPage } from '../../shared/public-page/public-page';
import { LinkOutcome } from './link-outcome';
import { NewAccountFields } from './new-account-fields';

/**
 * The page behind the link of a registration. Only whoever reads the mailbox gets here, so this is where the
 * shop, the name and the password are chosen.
 */
@Component({
  selector: 'app-confirm-registration',
  imports: [
    Field,
    FieldControl,
    FormActions,
    LegalLinks,
    LinkOutcome,
    NewAccountFields,
    PageHeading,
    PublicPage,
    ReactiveFormsModule,
    SaveForm,
  ],
  templateUrl: './confirm-registration.html',
  styleUrl: './auth.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmRegistration {
  protected readonly t = inject(Texts).t;
  protected readonly link = inject(EmailLink);
  private readonly authApi = inject(AuthApi);
  private readonly language = inject(Language);

  protected readonly registration = linkedSignal<number, RegistrationPreview | undefined>({
    source: this.link.count,
    computation: () => undefined,
  });

  private readonly builder = inject(NonNullableFormBuilder);
  /** Has no fields. It gives the button the same behaviour as every other one that sends something. */
  protected readonly opening = this.builder.group({});
  protected readonly form = this.builder.group({
    shopName: ['', [required, maxLength(120)]],
    fullName: ['', [required, maxLength(120)]],
    password: ['', [required, newPassword]],
    acceptedTerms: [
      false,
      // While the texts are a draft there is no version, and nothing to tick.
      ({ value }: AbstractControl<boolean>) =>
        value || this.registration()?.termsVersion === undefined ? null : { REQUIRED: true },
    ],
  });
  protected readonly termsMessages: FieldMessages = { REQUIRED: 'legal.acceptFirst' };
  protected readonly documents = ['TERMS', 'DATA_PROCESSING'] as const;

  constructor() {
    this.link.open();
  }

  protected readonly open = async (): Promise<void> => {
    this.registration.set(
      await this.link.send((token) => this.authApi.lookUpRegistration({ token })),
    );
  };

  protected readonly create = async (): Promise<void> => {
    const { shopName, fullName, password, acceptedTerms } = this.form.getRawValue();
    await this.link.send((token) =>
      this.authApi.confirmRegistration({
        token,
        shopName: toLine(shopName),
        fullName: toLine(fullName),
        password,
        language: this.language.forApi(),
        acceptedTerms: acceptedTerms ? this.registration()?.termsVersion : undefined,
      }),
    );
    await this.link.finish('account');
  };
}
