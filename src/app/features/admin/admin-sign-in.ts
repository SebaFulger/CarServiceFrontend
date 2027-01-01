import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { Field } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { Revealable } from '../../shared/forms/revealable';
import { SaveForm } from '../../shared/forms/save-form';
import { required, toLine } from '../../shared/forms/validators';
import { Notice } from '../../shared/notice/notice';
import { AdminClient } from './admin-client';

/** The way into the admin area. The accounts of shops do not work here. */
@Component({
  selector: 'app-admin-sign-in',
  imports: [
    Field,
    FieldControl,
    FormActions,
    Notice,
    PageHeading,
    ReactiveFormsModule,
    Revealable,
    SaveForm,
  ],
  templateUrl: './admin-sign-in.html',
  styleUrl: './admin-sign-in.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminSignIn {
  protected readonly client = inject(AdminClient);
  protected readonly t = inject(Texts).t;

  /** The general text speaks of a registration, and nobody registers here. */
  protected readonly explained = computed(() => ({
    INVALID_CREDENTIALS: this.t('admin.credentials'),
  }));
  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', required],
    password: ['', required],
  });

  protected readonly signIn = async (): Promise<void> => {
    const { email, password } = this.form.getRawValue();
    await this.client.signIn({ email: toLine(email), password });
  };
}
