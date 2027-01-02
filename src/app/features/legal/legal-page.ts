import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { loader } from '../../core/api/loader';
import { LegalDocumentKind } from '../../core/api/models';
import { PlatformApi } from '../../core/api/platform-api';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { Viewport } from '../../core/layout/viewport';
import { Session } from '../../core/session/session';
import { LEGAL_PAGES } from '../../shared/legal/legal-pages';
import { ProblemMessage } from '../../shared/message/problem-message';
import { PublicPage } from '../../shared/public-page/public-page';

/**
 * Terms, privacy policy, processing agreement or cookies, for everybody, signed in or not. The server has the texts, so
 * that an old app never shows an old one (ADR 0031).
 */
@Component({
  selector: 'app-legal-page',
  imports: [PageHeading, ProblemMessage, PublicPage, RouterLink],
  templateUrl: './legal-page.html',
  styleUrl: './legal-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LegalPage {
  /** From the route. */
  readonly document = input.required<LegalDocumentKind>();

  protected readonly t = inject(Texts).t;
  protected readonly formats = inject(Formats);
  protected readonly session = inject(Session);
  protected readonly wide = inject(Viewport).wide;
  private readonly language = inject(Language);
  private readonly platformApi = inject(PlatformApi);

  protected readonly pages = LEGAL_PAGES;
  protected readonly text = loader(
    () => ({ document: this.document(), language: this.language.forApi() }),
    ({ document, language }) => this.platformApi.legalDocument(document, language),
  );
}
