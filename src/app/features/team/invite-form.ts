import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { InvitationsApi } from '../../core/api/invitations-api';
import { Role } from '../../core/api/models';
import { Texts } from '../../core/i18n/texts';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { SaveForm } from '../../shared/forms/save-form';
import { email, maxLength, required, toLine } from '../../shared/forms/validators';
import { Page } from '../../shared/page/page';
import { RoleOptions } from './role-options';

/** Invites a colleague by email. They choose their name and password themselves. */
@Component({
  selector: 'app-invite-form',
  imports: [Field, FieldControl, FormActions, Page, ReactiveFormsModule, RoleOptions, SaveForm],
  templateUrl: './invite-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InviteForm {
  protected readonly t = inject(Texts).t;
  private readonly invitationsApi = inject(InvitationsApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  /** Only for someone in this team. The API does not say that an address has an account elsewhere. */
  protected readonly emailMessages: FieldMessages = {
    INVALID_FORMAT: 'field.email',
    TAKEN: 'invite.inTeam',
  };
  private readonly builder = inject(NonNullableFormBuilder);
  protected readonly form = this.builder.group({
    email: ['', [required, maxLength(254), email]],
    role: this.builder.control<Role>('MECHANIC'),
  });
  protected readonly back = computed(() => ({
    address: this.visits.lastAddressOf('/team'),
    name: this.t('team.title'),
  }));

  constructor() {
    inject(UnsavedChanges).watch(this.form);
  }

  protected readonly invite: Work = async (stillOpen) => {
    const { email, role } = this.form.getRawValue();
    const invitation = await firstValueFrom(
      this.invitationsApi.invite({ email: toLine(email), role }),
    );
    this.form.markAsPristine();
    if (stillOpen()) {
      await this.visits.returnTo(this.back().address, { replaceUrl: true });
    }
    await this.overlays.notify(this.t('invite.sent', { email: invitation.email }));
  };
}
