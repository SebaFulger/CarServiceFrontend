import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AuthApi } from '../../core/api/auth-api';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { EmailLink } from '../../core/session/email-link';
import { FormActions } from '../../shared/forms/form-actions';
import { SaveForm } from '../../shared/forms/save-form';
import { PublicPage } from '../../shared/public-page/public-page';
import { LinkOutcome } from './link-outcome';

const TEXTS: Record<'registration' | 'email', Record<'heading' | 'text' | 'button', TextKey>> = {
  registration: {
    heading: 'link.confirmAccount',
    text: 'link.confirmAccountText',
    button: 'auth.register',
  },
  email: {
    heading: 'link.confirmEmail',
    text: 'link.confirmEmailText',
    button: 'link.confirmEmailButton',
  },
};

/** The page behind a link that only has to be confirmed: a new account, or another email. */
@Component({
  selector: 'app-confirm-link',
  imports: [FormActions, LinkOutcome, PageHeading, PublicPage, ReactiveFormsModule, SaveForm],
  template: `
    <app-public-page>
      @if (link.state() === 'ready') {
        <form [formGroup]="form" [appSaveForm]="confirm">
          <h1 appPageHeading>{{ t(texts().heading) }}</h1>
          <p class="about">{{ t(texts().text) }}</p>
          <app-form-actions
            [docked]="false"
            [label]="t(texts().button)"
            [busyLabel]="t('link.confirming')"
            [answerLost]="t('link.maybeDone')"
          />
        </form>
      } @else {
        <app-link-outcome [kind]="kind()" />
      }
    </app-public-page>
  `,
  styleUrl: './auth.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmLink {
  /** Bound to the data of the route. */
  readonly kind = input.required<'registration' | 'email'>();

  protected readonly t = inject(Texts).t;
  protected readonly link = inject(EmailLink);
  private readonly authApi = inject(AuthApi);

  /** Has no fields. It gives the button the same behaviour as every other one that sends something. */
  protected readonly form = inject(NonNullableFormBuilder).group({});
  protected readonly texts = computed(() => TEXTS[this.kind()]);

  constructor() {
    this.link.open();
  }

  protected readonly confirm = async (): Promise<void> => {
    if (this.kind() === 'registration') {
      await this.link.send((token) => this.authApi.confirmRegistration({ token }));
      await this.link.finish('account');
    } else {
      await this.link.send((token) => this.authApi.confirmEmailChange({ token }));
      await this.link.finish('email');
    }
  };
}
