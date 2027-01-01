import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Texts } from '../../core/i18n/texts';
import { Field } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { NEW_PASSWORD_MESSAGES } from '../../shared/forms/new-password-messages';
import { Revealable } from '../../shared/forms/revealable';

/** What everyone chooses who makes an account behind a link. The link has already said the email. */
@Component({
  selector: 'app-new-account-fields',
  imports: [Field, FieldControl, ReactiveFormsModule, Revealable],
  template: `
    <!-- Tells a password manager whose password this is. -->
    <input type="text" autocomplete="username" [value]="email()" hidden />
    <app-field [label]="t('auth.fullName')">
      <input
        class="control"
        type="text"
        [formControl]="fullName()"
        appControl
        autocomplete="name"
      />
    </app-field>
    <app-field
      [label]="t('auth.password')"
      [hint]="t('field.newPasswordHint')"
      [messages]="passwordMessages"
    >
      <app-revealable>
        <input
          class="control"
          type="password"
          [formControl]="password()"
          appControl
          autocomplete="new-password"
        />
      </app-revealable>
    </app-field>
  `,
  styles: ':host { display: contents }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewAccountFields {
  readonly email = input.required<string>();
  readonly fullName = input.required<FormControl<string>>();
  readonly password = input.required<FormControl<string>>();

  protected readonly t = inject(Texts).t;
  protected readonly passwordMessages = NEW_PASSWORD_MESSAGES;
}
