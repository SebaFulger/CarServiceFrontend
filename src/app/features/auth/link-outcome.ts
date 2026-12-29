import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { EmailLink } from '../../core/session/email-link';
import { Session } from '../../core/session/session';
import { Message } from '../../shared/message/message';

export type LinkKind = 'registration' | 'reset' | 'invitation' | 'email';

interface Way {
  readonly address: string;
  readonly text: TextKey;
}

const SIGN_IN: Way = { address: '/sign-in', text: 'auth.signIn' };
const ACCOUNT: Way = { address: '/account', text: 'link.toAccount' };

/** Why a link may not work any more, and what to do then. The server does not say which it is. */
const DEAD: Record<LinkKind, { readonly text: TextKey; readonly ways: readonly Way[] }> = {
  registration: {
    text: 'link.deadRegistration',
    ways: [SIGN_IN, { address: '/register', text: 'auth.toRegister' }],
  },
  reset: {
    text: 'link.deadReset',
    ways: [{ address: '/forgot-password', text: 'link.newReset' }, SIGN_IN],
  },
  invitation: { text: 'link.deadInvitation', ways: [SIGN_IN] },
  email: { text: 'link.deadEmail', ways: [ACCOUNT] },
};

const DONE: Record<LinkKind, { readonly heading: TextKey; readonly next: TextKey }> = {
  registration: { heading: 'link.accountDone', next: 'auth.registered' },
  reset: { heading: 'link.passwordDone', next: 'auth.passwordChanged' },
  invitation: { heading: 'link.accountDone', next: 'auth.registered' },
  email: { heading: 'link.emailDone', next: 'auth.emailChanged' },
};

/** Stands in for the page of a link that does not work, or that has worked while someone is signed in here. */
@Component({
  selector: 'app-link-outcome',
  imports: [Message, PageHeading, RouterLink],
  template: `
    <h1 appPageHeading>{{ heading() }}</h1>
    <app-message [text]="text()">
      @for (way of ways(); track way.address; let first = $first) {
        <a class="button" [class.button-quiet]="!first" [routerLink]="way.address">
          {{ t(way.text) }}
        </a>
      }
    </app-message>
  `,
  styleUrl: './link-outcome.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinkOutcome {
  readonly kind = input.required<LinkKind>();

  protected readonly t = inject(Texts).t;
  private readonly link = inject(EmailLink);
  private readonly session = inject(Session);

  protected readonly heading = computed(() => {
    switch (this.link.state()) {
      case 'done':
        return this.t(DONE[this.kind()].heading);
      case 'dead':
        return this.t('link.deadTitle');
      default:
        return this.t('link.missingTitle');
    }
  });
  protected readonly text = computed(() => {
    switch (this.link.state()) {
      case 'done':
        return this.doneText();
      case 'dead':
        return this.t(DEAD[this.kind()].text);
      default:
        return this.t('link.missing');
    }
  });
  protected readonly ways = computed(() => {
    if (this.link.state() !== 'done') {
      return DEAD[this.kind()].ways;
    }
    return [this.session.user() === undefined ? SIGN_IN : ACCOUNT];
  });

  private doneText(): string {
    const user = this.session.user();
    if (user === undefined) {
      // The page for signing in did not open, most likely for want of a signal.
      return this.t(DONE[this.kind()].next);
    }
    return this.kind() === 'email'
      ? this.t('link.emailDoneText')
      : this.t('link.someoneElse', { name: user.fullName });
  }
}
