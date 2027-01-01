import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Role } from '../../core/api/models';
import { ROLE_TEXTS } from '../../core/i18n/role-texts';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';

const ROLES: readonly { readonly value: Role; readonly text: TextKey; readonly about: TextKey }[] =
  [
    { value: 'MECHANIC', text: ROLE_TEXTS.MECHANIC, about: 'role.mechanicAbout' },
    { value: 'OWNER', text: ROLE_TEXTS.OWNER, about: 'role.ownerAbout' },
    { value: 'READ_ONLY', text: ROLE_TEXTS.READ_ONLY, about: 'role.readOnlyAbout' },
  ];

/** The roles and what each of them may do. Stands in a fieldset whose legend asks for the role. */
@Component({
  selector: 'app-role-options',
  imports: [ReactiveFormsModule],
  template: `
    @for (role of roles; track role.value) {
      <label class="option">
        <input type="radio" name="role" [formControl]="control()" [value]="role.value" />
        <span>
          <strong>{{ t(role.text) }}</strong>
          <span>{{ t(role.about) }}</span>
        </span>
      </label>
    }
  `,
  styleUrl: './role-options.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleOptions {
  readonly control = input.required<FormControl<Role>>();

  protected readonly t = inject(Texts).t;
  protected readonly roles = ROLES;
}
