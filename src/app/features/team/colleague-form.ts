import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Attempt, Work } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { Role, User } from '../../core/api/models';
import { UsersApi } from '../../core/api/users-api';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { ROLE_TEXTS } from '../../core/i18n/role-texts';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { PageTitle } from '../../core/layout/page-title';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { FormSkeleton } from '../../shared/forms/form-skeleton';
import { NEW_PASSWORD_MESSAGES } from '../../shared/forms/new-password-messages';
import { Revealable } from '../../shared/forms/revealable';
import { SaveForm } from '../../shared/forms/save-form';
import { email, maxLength, newPassword, required, toLine } from '../../shared/forms/validators';
import { ItemActions } from '../../shared/item-actions/item-actions';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';

const ROLES: readonly { readonly value: Role; readonly text: TextKey; readonly about: TextKey }[] =
  [
    { value: 'MECHANIC', text: ROLE_TEXTS.MECHANIC, about: 'role.mechanicAbout' },
    { value: 'OWNER', text: ROLE_TEXTS.OWNER, about: 'role.ownerAbout' },
    { value: 'READ_ONLY', text: ROLE_TEXTS.READ_ONLY, about: 'role.readOnlyAbout' },
  ];

/** Adds a colleague with an initial password, or changes and removes one. */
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
    Revealable,
    SaveForm,
  ],
  templateUrl: './colleague-form.html',
  styleUrl: './colleague-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ColleagueForm {
  /** Left out for a new colleague. */
  readonly id = input<string>();

  protected readonly problemTexts = inject(ProblemTexts);
  protected readonly t = inject(Texts).t;
  private readonly usersApi = inject(UsersApi);
  private readonly session = inject(Session);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly roles = ROLES;
  protected readonly emailMessages: FieldMessages = {
    INVALID_FORMAT: 'field.email',
    TAKEN: 'problem.emailTaken',
  };
  protected readonly passwordMessages = NEW_PASSWORD_MESSAGES;

  private readonly builder = inject(NonNullableFormBuilder);
  protected readonly form = this.builder.group({
    fullName: ['', [required, maxLength(120)]],
    email: ['', [required, maxLength(254), email]],
    password: ['', [required, newPassword]],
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
        untracked(() => {
          this.fill(colleague);
        });
      }
    });
  }

  protected readonly save: Work = async (stillOpen) => {
    const colleague = this.colleague.data();
    const message = colleague === undefined ? await this.create() : await this.update(colleague);
    await this.leave(message, stillOpen);
  };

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

  /** Like `update`, returns what there is to say about it. */
  private async create(): Promise<string> {
    const { fullName, email, password, role } = this.form.getRawValue();
    const colleague = await firstValueFrom(
      this.usersApi.create({ fullName: toLine(fullName), email: toLine(email), password, role }),
    );
    return this.t('colleague.added', { name: colleague.fullName });
  }

  private async update({ id, version }: User): Promise<string> {
    const { fullName, role, active } = this.form.getRawValue();
    await firstValueFrom(
      this.usersApi.update(id, { fullName: toLine(fullName), role, active, version }),
    );
    if (this.own()) {
      // The change is saved either way. Without a connection it shows after the next refresh.
      await this.session.reloadUser().catch(() => undefined);
    }
    return this.t('colleague.saved');
  }

  private async leave(message: string, stillOpen: () => boolean): Promise<void> {
    this.form.markAsPristine();
    if (stillOpen()) {
      // Owners who give up their role may no longer see the team.
      const address = this.session.isOwner() ? this.back().address : '/vehicles';
      await this.visits.returnTo(address, { replaceUrl: true });
    }
    await this.overlays.notify(message);
  }

  private fill({ fullName, email, role, active }: User): void {
    this.form.reset({ fullName, email, role, active });
    // Neither can be changed here, so the form does not wait for them.
    this.form.controls.email.disable();
    this.form.controls.password.disable();
  }
}
