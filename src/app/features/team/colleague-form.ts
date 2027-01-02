import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Attempt, Work } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { Role, User } from '../../core/api/models';
import { UsersApi } from '../../core/api/users-api';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { FIRST_PAGE } from '../../core/layout/first-page';
import { PageTitle } from '../../core/layout/page-title';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { Field } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { FormSkeleton } from '../../shared/forms/form-skeleton';
import { SaveForm } from '../../shared/forms/save-form';
import { maxLength, required, toLine } from '../../shared/forms/validators';
import { ItemActions } from '../../shared/item-actions/item-actions';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { RoleOptions } from './role-options';

/** Changes what someone in the team is called and may do, or removes them. */
@Component({
  selector: 'app-colleague-form',
  imports: [
    Field,
    FieldControl,
    FormActions,
    FormSkeleton,
    ItemActions,
    Notice,
    Page,
    ProblemMessage,
    ReactiveFormsModule,
    RoleOptions,
    SaveForm,
  ],
  templateUrl: './colleague-form.html',
  styleUrl: './colleague-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ColleagueForm {
  readonly id = input.required<string>();

  protected readonly problemTexts = inject(ProblemTexts);
  protected readonly t = inject(Texts).t;
  private readonly usersApi = inject(UsersApi);
  private readonly session = inject(Session);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  private readonly builder = inject(NonNullableFormBuilder);
  protected readonly form = this.builder.group({
    fullName: ['', [required, maxLength(120)]],
    role: this.builder.control<Role>('MECHANIC'),
    active: true,
  });

  protected readonly colleague = loader(this.id, (id) => this.usersApi.get(id));
  /**
   * Owners may change their own name and role here. Locking themselves out is left to another owner,
   * who can also undo it.
   */
  protected readonly own = computed(() => this.id() === this.session.user()?.id);
  protected readonly removable = computed(() => (this.own() ? undefined : this.colleague.data()));
  protected readonly removal = new Attempt();
  protected readonly back = computed(() => ({
    address: this.visits.lastAddressOf('/team'),
    name: this.t('team.title'),
  }));

  constructor() {
    inject(UnsavedChanges).watch(this.form);
    const title = inject(PageTitle);
    effect(() => {
      const colleague = this.colleague.data();
      if (colleague !== undefined) {
        title.showSubject(colleague.fullName);
        this.form.reset(colleague);
      }
    });
  }

  protected readonly save: Work = async (stillOpen) => {
    const colleague = this.colleague.data();
    if (colleague === undefined) {
      return;
    }
    const { fullName, role, active } = this.form.getRawValue();
    const { id, version } = colleague;
    await firstValueFrom(
      this.usersApi.update(id, { fullName: toLine(fullName), role, active, version }),
    );
    if (this.own()) {
      // The change is saved either way. Without a connection it shows after the next refresh.
      await this.session.reloadUser().catch(() => undefined);
    }
    await this.leave(this.t('colleague.saved'), stillOpen);
  };

  protected reloadColleague(): void {
    this.colleague.reload();
  }

  protected async remove({ id, fullName: name }: User): Promise<void> {
    const confirmed = await this.overlays.confirm({
      title: this.t('colleague.removeTitle', { name }),
      text: this.t('colleague.removeText'),
      confirm: this.t('colleague.remove'),
      destructive: true,
    });
    if (confirmed) {
      await this.removal.run(async (stillOpen) => {
        await firstValueFrom(this.usersApi.delete(id));
        await this.leave(this.t('colleague.removed', { name }), stillOpen);
      });
    }
  }

  private async leave(message: string, stillOpen: () => boolean): Promise<void> {
    this.form.markAsPristine();
    if (stillOpen()) {
      // Owners who give up their role may no longer see the team.
      const address = this.session.isOwner() ? this.back().address : FIRST_PAGE;
      await this.visits.returnTo(address, { replaceUrl: true });
    }
    await this.overlays.notify(message);
  }
}
