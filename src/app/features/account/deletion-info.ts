import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { Session } from '../../core/session/session';
import { PublicPage } from '../../shared/public-page/public-page';
import { DeletionFacts } from './deletion-facts';

const FORM = '/account/delete';

/** How to delete an account, for someone who no longer has the app. Google Play links to this page (ADR 0021). */
@Component({
  selector: 'app-deletion-info',
  imports: [DeletionFacts, PageHeading, PublicPage, RouterLink],
  template: `
    <app-public-page>
      <article>
        <h1 appPageHeading>{{ t('deletion.infoTitle', { app: t('app.name') }) }}</h1>
        <p class="lead">{{ t('deletion.infoText', { app: t('app.name') }) }}</p>
        <section>
          <h2>{{ t('deletion.how') }}</h2>
          <ol>
            <li>{{ t('deletion.howSignIn') }}</li>
            <li>{{ t('deletion.howFind') }}</li>
            <li>{{ t('deletion.howConfirm') }}</li>
          </ol>
          <div class="ways">
            @if (session.user()) {
              <a class="button button-large" [routerLink]="form">{{ t('deletion.goOn') }}</a>
            } @else {
              <a
                class="button button-large"
                routerLink="/sign-in"
                [queryParams]="{ returnUrl: form }"
              >
                {{ t('auth.signIn') }}
              </a>
              <a class="link" routerLink="/forgot-password">{{ t('forgot.title') }}</a>
            }
          </div>
        </section>
        <app-deletion-facts />
        <section>
          <h2>{{ t('deletion.infoOwner') }}</h2>
          <p>{{ t('deletion.infoOwnerText') }}</p>
        </section>
      </article>
    </app-public-page>
  `,
  styleUrl: './deletion-info.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeletionInfo {
  protected readonly t = inject(Texts).t;
  protected readonly session = inject(Session);
  protected readonly form = FORM;
}
