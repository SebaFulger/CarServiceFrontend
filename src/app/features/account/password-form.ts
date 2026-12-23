import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { UsersApi } from '../../core/api/users-api';
import { Texts } from '../../core/i18n/texts';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { Field } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { NEW_PASSWORD_MESSAGES } from '../../shared/forms/new-password-messages';
import { Revealable } from '../../shared/forms/revealable';
import { SaveForm } from '../../shared/forms/save-form';
import { newPassword, required } from '../../shared/forms/validators';
import { Page } from '../../shared/page/page';

@Component({
  selector: 'app-password-form',
  imports: [Field, FieldControl, FormActions, Page, ReactiveFormsModule, Revealable, SaveForm],
  templateUrl: './password-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasswordForm {
  protected readonly session = inject(Session);
  protected readonly t = inject(Texts).t;
  private readonly usersApi = inject(UsersApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly newPasswordMessages = NEW_PASSWORD_MESSAGES;
  protected readonly form = inject(NonNullableFormBuilder).group({
    currentPassword: ['', required],
    newPassword: ['', [required, newPassword]],
  });
  protected readonly back = computed(() => ({
    address: '/account',
    name: this.t('account.title'),
  }));

  constructor() {
    inject(UnsavedChanges).watch(this.form);
  }

  protected readonly save: Work = async (stillOpen) => {
    await firstValueFrom(this.usersApi.changePassword(this.form.getRawValue()));
    this.form.markAsPristine();
    if (stillOpen()) {
      await this.visits.returnTo('/account', { replaceUrl: true });
    }
    await this.overlays.notify(this.t('password.saved'));
  };
}
