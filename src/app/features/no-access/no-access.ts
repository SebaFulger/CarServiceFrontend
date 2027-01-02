import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ROLE_TEXTS } from '../../core/i18n/role-texts';
import { Texts } from '../../core/i18n/texts';
import { FIRST_PAGE } from '../../core/layout/first-page';
import { Session } from '../../core/session/session';
import { Message } from '../../shared/message/message';
import { Page } from '../../shared/page/page';

@Component({
  selector: 'app-no-access',
  imports: [Message, Page, RouterLink],
  template: `
    <app-page [heading]="t('noAccess.title')">
      <app-message [text]="t('noAccess.text', { role: role() })">
        <a class="button" [routerLink]="firstPage">{{ t('noAccess.home') }}</a>
      </app-message>
    </app-page>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoAccess {
  protected readonly t = inject(Texts).t;
  protected readonly firstPage = FIRST_PAGE;
  private readonly session = inject(Session);

  protected readonly role = computed(() => {
    const user = this.session.user();
    return user === undefined ? '' : this.t(ROLE_TEXTS[user.role]).toLowerCase();
  });
}
