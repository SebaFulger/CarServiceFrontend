import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Texts } from '../../core/i18n/texts';
import { LanguageSwitch } from '../language-switch/language-switch';
import { LegalFoot } from '../legal/legal-foot';

/** The frame of the pages that anyone can open. */
@Component({
  selector: 'app-public-page',
  imports: [LanguageSwitch, LegalFoot, RouterLink],
  template: `
    <header>
      <a class="mark" routerLink="/">{{ t('app.name') }}</a>
      <app-language-switch [short]="true" />
      <ng-content select="[headerLink]" />
    </header>
    <main><ng-content /></main>
    <app-legal-foot [apart]="hasForm()" />
  `,
  styleUrl: './public-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicPage {
  /** What is typed here would be lost with the page, so the links below it open apart. */
  readonly hasForm = input(false);

  protected readonly t = inject(Texts).t;
}
