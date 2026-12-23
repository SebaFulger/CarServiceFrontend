import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../../core/api/auth-api';
import { LoginRequest } from '../../core/api/models';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { Session } from '../../core/session/session';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { NEW_PASSWORD_MESSAGES } from '../../shared/forms/new-password-messages';
import { Revealable } from '../../shared/forms/revealable';
import { SaveForm } from '../../shared/forms/save-form';
import { email, maxLength, newPassword, required, toLine } from '../../shared/forms/validators';
import { PublicPage } from '../../shared/public-page/public-page';

@Component({
  selector: 'app-register',
  imports: [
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
  private readonly session = inject(Session);
  private readonly router = inject(Router);

  protected readonly emailMessages: FieldMessages = {
    INVALID_FORMAT: 'field.email',
    TAKEN: 'problem.emailTaken',
  };
  protected readonly passwordMessages = NEW_PASSWORD_MESSAGES;

  protected readonly form = inject(NonNullableFormBuilder).group({
    shopName: ['', [required, maxLength(120)]],
    fullName: ['', [required, maxLength(120)]],
    email: ['', [required, maxLength(254), email]],
    password: ['', [required, newPassword]],
  });

  protected readonly register = async (): Promise<void> => {
    const { shopName, fullName, email, password } = this.form.getRawValue();
    const credentials = { email: toLine(email), password };
    await firstValueFrom(
      this.authApi.register({
        shopName: toLine(shopName),
        fullName: toLine(fullName),
        ...credentials,
      }),
    );
    await this.open(credentials);
  };

  /** The account exists by now. If signing in fails, trying to register again would fail as well. */
  private async open(credentials: LoginRequest): Promise<void> {
    try {
      await this.session.signIn(credentials);
    } catch {
      await this.router.navigate(['/sign-in'], { queryParams: { registered: '' } });
      return;
    }
    await this.router.navigateByUrl('/vehicles', { replaceUrl: true });
  }
}
