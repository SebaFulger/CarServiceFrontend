import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Texts } from '../../core/i18n/texts';
import { LanguageSwitch } from '../language-switch/language-switch';

/** The frame of the pages that anyone can open. */
@Component({
  selector: 'app-public-page',
  imports: [LanguageSwitch, RouterLink],
  template: `
    <header>
      <a class="mark" routerLink="/">{{ t('app.name') }}</a>
      <app-language-switch [short]="true" />
      <ng-content select="[headerLink]" />
    </header>
    <main><ng-content /></main>
  `,
  styleUrl: './public-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicPage {
  protected readonly t = inject(Texts).t;
}
