import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { UsersApi } from '../../core/api/users-api';
import { Texts } from '../../core/i18n/texts';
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
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';

/** One's own name, as it stands on the work one has done. */
@Component({
  selector: 'app-name-form',
  imports: [
    Field,
    FieldControl,
    FormActions,
    FormSkeleton,
    Page,
    ProblemMessage,
    ReactiveFormsModule,
    SaveForm,
  ],
  template: `
    <app-page [heading]="t('ownName.title')" [back]="back()">
      @if (me.problem(); as problem) {
        <app-problem-message [problem]="problem" (retry)="me.reload()" />
      } @else if (me.data()) {
        <form class="form" [formGroup]="form" [appSaveForm]="save">
          <fieldset>
            <legend class="visually-hidden">{{ t('ownName.title') }}</legend>
            <app-field [label]="t('auth.fullName')" [hint]="t('ownName.hint')">
              <input
                class="control"
                type="text"
                formControlName="fullName"
                appControl
                autocomplete="name"
              />
            </app-field>
          </fieldset>
          <app-form-actions
            [label]="t('ownName.save')"
            [cancel]="back().address"
            (reload)="me.reload()"
          />
        </form>
      } @else {
        <app-form-skeleton />
      }
    </app-page>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NameForm {
  protected readonly t = inject(Texts).t;
  private readonly usersApi = inject(UsersApi);
  private readonly session = inject(Session);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly form = inject(NonNullableFormBuilder).group({
    fullName: ['', [required, maxLength(120)]],
  });
  /** Fresh from the server, because an owner may have changed it since this session began. */
  protected readonly me = loader(
    () => 'me',
    () => this.usersApi.me(),
  );
  protected readonly back = computed(() => ({
    address: '/account',
    name: this.t('account.title'),
  }));

  constructor() {
    inject(UnsavedChanges).watch(this.form);
    effect(() => {
      const me = this.me.data();
      if (me !== undefined) {
        this.form.reset(me);
      }
    });
  }

  protected readonly save: Work = async (stillOpen) => {
    const me = this.me.data();
    if (me === undefined) {
      return;
    }
    const fullName = toLine(this.form.getRawValue().fullName);
    await firstValueFrom(this.usersApi.updateMe({ fullName, version: me.version }));
    // The menu shows the name. The change is saved even if it cannot be loaded right now.
    await this.session.reloadUser().catch(() => undefined);
    this.form.markAsPristine();
    if (stillOpen()) {
      await this.visits.returnTo('/account', { replaceUrl: true });
    }
    await this.overlays.notify(this.t('ownName.saved'));
  };
}
