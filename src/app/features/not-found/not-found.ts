import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { Message } from '../../shared/message/message';
import { PublicPage } from '../../shared/public-page/public-page';

@Component({
  selector: 'app-not-found',
  imports: [Message, PageHeading, PublicPage, RouterLink],
  template: `
    <app-public-page>
      <h1 appPageHeading>{{ t('notFound.title') }}</h1>
      <app-message [text]="t('notFound.text')">
        <a class="button" routerLink="/">{{ t('notFound.home') }}</a>
      </app-message>
    </app-public-page>
  `,
  styleUrl: './not-found.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFound {
  protected readonly t = inject(Texts).t;
}
