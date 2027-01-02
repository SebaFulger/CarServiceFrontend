import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../../core/api/auth-api';
import { Available } from '../../core/api/available';
import { Language } from '../../core/i18n/language';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { EmailSent } from '../../shared/email-sent/email-sent';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { SaveForm } from '../../shared/forms/save-form';
import { email, maxLength, required, toLine } from '../../shared/forms/validators';
import { PublicPage } from '../../shared/public-page/public-page';

/**
 * Asks for a new shop, and for nothing but the email: anyone can type anyone's address, so everything else is
 * asked behind the link (ADR 0012). The email also tells someone who already has an account. This page tells
 * nobody.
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
  protected readonly available = inject(Available);

  protected readonly emailMessages: FieldMessages = { INVALID_FORMAT: 'field.email' };
  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [required, maxLength(254), email]],
  });

  /** Set once an email is on its way. The form keeps what was typed, to send it again or to correct it. */
  protected readonly sentTo = signal<string | undefined>(undefined);

  constructor() {
    this.available.ask();
  }

  protected readonly register = async (): Promise<void> => {
    const email = toLine(this.form.getRawValue().email);
    await firstValueFrom(this.authApi.register({ email, language: this.language.forApi() }));
    this.sentTo.set(email);
  };
}
