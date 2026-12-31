import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { OUTBOX } from '../../core/device/outbox';
import { Formats } from '../../core/i18n/formats';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { FIRST_PAGE } from '../../core/layout/first-page';
import { PageHeading } from '../../core/layout/page-heading';
import { Changed } from '../../core/session/email-link';
import { safeReturnUrl } from '../../core/session/return-url';
import { Session } from '../../core/session/session';
import { Field } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { Revealable } from '../../shared/forms/revealable';
import { SaveForm } from '../../shared/forms/save-form';
import { required, toLine } from '../../shared/forms/validators';
import { Notice } from '../../shared/notice/notice';
import { PublicPage } from '../../shared/public-page/public-page';

const NEWS: ReadonlyMap<string, TextKey> = new Map<Changed, TextKey>([
  ['account', 'auth.registered'],
  ['password', 'auth.passwordChanged'],
  ['email', 'auth.emailChanged'],
]);

@Component({
  selector: 'app-sign-in',
  imports: [
    Field,
    FieldControl,
    FormActions,
    Notice,
    PageHeading,
    PublicPage,
    ReactiveFormsModule,
    Revealable,
    RouterLink,
    SaveForm,
  ],
  templateUrl: './sign-in.html',
  styleUrl: './auth.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignIn {
  /** Bound to the address: the page that asked for a session. */
  readonly returnUrl = input<string>();
  /** Bound to the address: what the link from an email has just changed. */
  readonly changed = input<string>();

  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly outbox = inject(OUTBOX);
  protected readonly session = inject(Session);
  protected readonly formats = inject(Formats);
  private readonly router = inject(Router);

  /** What waits on this phone, whoever it belongs to. The next person who signs in reads it too, so it has no name. */
  protected readonly unsent = computed(() => {
    const waiting = this.outbox?.others() ?? 0;
    return waiting === 0 ? undefined : this.texts.count('count.unsent', waiting);
  });
  /** Anyone may have edited the address. */
  protected readonly news = computed(() => NEWS.get(this.changed() ?? ''));

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', required],
    password: ['', required],
  });

  protected readonly signIn = async (): Promise<void> => {
    const { email, password } = this.form.getRawValue();
    await this.session.signIn({ email: toLine(email), password });
    await this.router.navigateByUrl(safeReturnUrl(this.returnUrl()) ?? FIRST_PAGE, {
      replaceUrl: true,
    });
  };
}
