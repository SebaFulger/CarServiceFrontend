import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { toProblem } from '../../core/api/problem';
import { UsersApi } from '../../core/api/users-api';
import { OUTBOX } from '../../core/device/outbox';
import { Texts } from '../../core/i18n/texts';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { Field } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { Revealable } from '../../shared/forms/revealable';
import { SaveForm } from '../../shared/forms/save-form';
import { required } from '../../shared/forms/validators';
import { Page } from '../../shared/page/page';
import { DeletionFacts } from './deletion-facts';

/** Deletes the account of whoever is signed in, for good (ADR 0021). A shop without an owner is closed instead. */
@Component({
  selector: 'app-deletion-form',
  imports: [
    DeletionFacts,
    Field,
    FieldControl,
    FormActions,
    Page,
    ReactiveFormsModule,
    Revealable,
    RouterLink,
    SaveForm,
  ],
  templateUrl: './deletion-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeletionForm {
  protected readonly session = inject(Session);
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly usersApi = inject(UsersApi);
  private readonly overlays = inject(Overlays);
  private readonly outbox = inject(OUTBOX);

  protected readonly back = computed(() => ({
    address: '/account',
    name: this.t('account.title'),
  }));
  /** Nobody else could take care of the shop. */
  protected readonly lastOwner = signal(false);
  /** What has not been sent from this phone goes too. */
  protected readonly unsent = computed(() => {
    const waiting = this.outbox?.entries().length ?? 0;
    return waiting === 0 ? undefined : this.texts.count('count.unsent', waiting);
  });

  protected readonly form = inject(NonNullableFormBuilder).group({
    currentPassword: ['', required],
  });

  constructor() {
    inject(UnsavedChanges).watch(this.form);
  }

  protected readonly delete: Work = async () => {
    this.lastOwner.set(false);
    // A password manager may have filled in the password, and then one tap would be all it takes.
    const sure = await this.overlays.confirm({
      title: this.t('deletion.question'),
      text: this.t('deletion.questionText', { email: this.session.user()?.email ?? '' }),
      confirm: this.t('deletion.button'),
      destructive: true,
    });
    if (!sure) {
      this.form.markAsDirty();
      return;
    }
    try {
      await firstValueFrom(this.usersApi.deleteMe(this.form.getRawValue()));
    } catch (error) {
      this.lastOwner.set(toProblem(error).code === 'LAST_OWNER');
      throw error;
    }
    // The page for signing in opens by itself, in every tab, and says what has happened.
    this.session.endWithAccount();
  };
}
