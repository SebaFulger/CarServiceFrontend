import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { websiteUrl } from '../../core/api/api-url';
import { LegalDocumentKind } from '../../core/api/models';
import { Language } from '../../core/i18n/language';
import { Texts } from '../../core/i18n/texts';
import { LEGAL_DOCUMENTS, LEGAL_PAGES } from './legal-pages';

/** The ways to the legal texts. */
@Component({
  selector: 'app-legal-links',
  imports: [RouterLink],
  template: `
    <ul>
      @for (page of pages(); track page.address) {
        <li>
          @if (apart()) {
            <a class="link" target="_blank" rel="noopener" [href]="page.website">
              {{ t(page.name) }}<span class="visually-hidden">, {{ t('legal.newTab') }}</span>
            </a>
          } @else {
            <a class="link" [routerLink]="page.address">{{ t(page.name) }}</a>
          }
        </li>
      }
    </ul>
  `,
  styleUrl: './legal-links.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LegalLinks {
  readonly documents = input<readonly LegalDocumentKind[]>(LEGAL_DOCUMENTS);
  /** In a tab of its own, or in the browser of a phone, because what is typed here would be lost. */
  readonly apart = input(false);

  protected readonly t = inject(Texts).t;
  private readonly language = inject(Language);
  protected readonly pages = computed(() =>
    this.documents().map((document) => {
      const page = LEGAL_PAGES[document];
      return { ...page, website: websiteUrl(page.address, this.language.current()) };
    }),
  );
}
