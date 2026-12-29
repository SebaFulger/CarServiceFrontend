import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AuthApi } from '../../core/api/auth-api';
import { InvitationPreview } from '../../core/api/models';
import { ROLE_TEXTS } from '../../core/i18n/role-texts';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { EmailLink } from '../../core/session/email-link';
import { Field } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { NEW_PASSWORD_MESSAGES } from '../../shared/forms/new-password-messages';
import { Revealable } from '../../shared/forms/revealable';
import { SaveForm } from '../../shared/forms/save-form';
import { maxLength, newPassword, required, toLine } from '../../shared/forms/validators';
import { PublicPage } from '../../shared/public-page/public-page';
import { LinkOutcome } from './link-outcome';

/**
 * The page behind the link of an invitation. What it says is fetched only after a click, like everything
 * that sends the token.
 */
@Component({
  selector: 'app-accept-invitation',
  imports: [
    Field,
    FieldControl,
    FormActions,
    LinkOutcome,
    PageHeading,
    PublicPage,
    ReactiveFormsModule,
    Revealable,
    SaveForm,
  ],
  templateUrl: './accept-invitation.html',
  styleUrl: './auth.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AcceptInvitation {
  protected readonly t = inject(Texts).t;
  protected readonly link = inject(EmailLink);
  private readonly authApi = inject(AuthApi);

  protected readonly roleTexts = ROLE_TEXTS;
  protected readonly passwordMessages = NEW_PASSWORD_MESSAGES;
  protected readonly invitation = signal<InvitationPreview | undefined>(undefined);

  private readonly builder = inject(NonNullableFormBuilder);
  /** Has no fields. It gives the button the same behaviour as every other one that sends something. */
  protected readonly opening = this.builder.group({});
  protected readonly form = this.builder.group({
    fullName: ['', [required, maxLength(120)]],
    password: ['', [required, newPassword]],
  });

  constructor() {
    this.link.open();
  }

  protected readonly open = async (): Promise<void> => {
    this.invitation.set(await this.link.send((token) => this.authApi.lookUpInvitation({ token })));
  };

  protected readonly accept = async (): Promise<void> => {
    const { fullName, password } = this.form.getRawValue();
    await this.link.send((token) =>
      this.authApi.acceptInvitation({ token, fullName: toLine(fullName), password }),
    );
    await this.link.finish('account');
  };
}
