import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../../core/api/auth-api';
import { Language } from '../../core/i18n/language';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { EmailSent } from '../../shared/email-sent/email-sent';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { NEW_PASSWORD_MESSAGES } from '../../shared/forms/new-password-messages';
import { Revealable } from '../../shared/forms/revealable';
import { SaveForm } from '../../shared/forms/save-form';
import { email, maxLength, newPassword, required, toLine } from '../../shared/forms/validators';
import { PublicPage } from '../../shared/public-page/public-page';

/**
 * Asks for a new shop. It is created only by the link in the email that follows, and that email also tells
 * someone who already has an account. This page tells nobody.
 */
@Component({
  selector: 'app-register',
  imports: [
    EmailSent,
    Field,
    FieldControl,
    FormActions,
    PageHeading,
    PublicPage,
    ReactiveFormsModule,
    Revealable,
    RouterLink,
    SaveForm,
  ],
  templateUrl: './register.html',
  styleUrl: './auth.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Register {
  protected readonly t = inject(Texts).t;
  private readonly authApi = inject(AuthApi);
  private readonly language = inject(Language);

  protected readonly emailMessages: FieldMessages = { INVALID_FORMAT: 'field.email' };
  protected readonly passwordMessages = NEW_PASSWORD_MESSAGES;

  protected readonly form = inject(NonNullableFormBuilder).group({
    shopName: ['', [required, maxLength(120)]],
    fullName: ['', [required, maxLength(120)]],
    email: ['', [required, maxLength(254), email]],
    password: ['', [required, newPassword]],
  });

  /** Set once an email is on its way. The form keeps what was typed, to send it again or to correct it. */
  protected readonly sentTo = signal<string | undefined>(undefined);

  protected readonly register = async (): Promise<void> => {
    const { shopName, fullName, email, password } = this.form.getRawValue();
    const address = toLine(email);
    await firstValueFrom(
      this.authApi.register({
        shopName: toLine(shopName),
        fullName: toLine(fullName),
        email: address,
        password,
        language: this.language.forApi(),
      }),
    );
    this.sentTo.set(address);
  };
}
