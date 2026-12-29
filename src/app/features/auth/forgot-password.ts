import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../../core/api/auth-api';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { EmailSent } from '../../shared/email-sent/email-sent';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { SaveForm } from '../../shared/forms/save-form';
import { email, maxLength, required, toLine } from '../../shared/forms/validators';
import { PublicPage } from '../../shared/public-page/public-page';

/** Asks for a link that sets a new password. Nobody learns here whether an address has an account. */
@Component({
  selector: 'app-forgot-password',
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
  templateUrl: './forgot-password.html',
  styleUrl: './auth.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForgotPassword {
  protected readonly t = inject(Texts).t;
  private readonly authApi = inject(AuthApi);

  protected readonly emailMessages: FieldMessages = { INVALID_FORMAT: 'field.email' };
  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [required, maxLength(254), email]],
  });
  protected readonly sentTo = signal<string | undefined>(undefined);

  protected readonly request = async (): Promise<void> => {
    const email = toLine(this.form.getRawValue().email);
    await firstValueFrom(this.authApi.requestPasswordReset({ email }));
    this.sentTo.set(email);
  };
}
