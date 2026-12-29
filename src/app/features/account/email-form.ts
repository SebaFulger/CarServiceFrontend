import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { UsersApi } from '../../core/api/users-api';
import { Texts } from '../../core/i18n/texts';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Session } from '../../core/session/session';
import { EmailSent } from '../../shared/email-sent/email-sent';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { Revealable } from '../../shared/forms/revealable';
import { SaveForm } from '../../shared/forms/save-form';
import { email, maxLength, required, toLine } from '../../shared/forms/validators';
import { Page } from '../../shared/page/page';

/** Asks for another email of one's own. The old one stays until the link in the new inbox is used. */
@Component({
  selector: 'app-email-form',
  imports: [
    EmailSent,
    Field,
    FieldControl,
    FormActions,
    Page,
    ReactiveFormsModule,
    Revealable,
    SaveForm,
  ],
  templateUrl: './email-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmailForm {
  protected readonly session = inject(Session);
  protected readonly t = inject(Texts).t;
  private readonly usersApi = inject(UsersApi);

  protected readonly emailMessages: FieldMessages = { INVALID_FORMAT: 'field.email' };
  protected readonly form = inject(NonNullableFormBuilder).group({
    newEmail: ['', [required, maxLength(254), email]],
    currentPassword: ['', required],
  });
  protected readonly sentTo = signal<string | undefined>(undefined);
  protected readonly back = computed(() => ({
    address: '/account',
    name: this.t('account.title'),
  }));

  constructor() {
    inject(UnsavedChanges).watch(this.form);
  }

  protected readonly request = async (): Promise<void> => {
    const { newEmail, currentPassword } = this.form.getRawValue();
    const email = toLine(newEmail);
    await firstValueFrom(this.usersApi.requestEmailChange({ newEmail: email, currentPassword }));
    this.form.markAsPristine();
    this.sentTo.set(email);
  };
}
