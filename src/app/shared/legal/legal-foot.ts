import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Texts } from '../../core/i18n/texts';
import { LegalLinks } from './legal-links';

/** The end of every page that anyone can open. */
@Component({
  selector: 'app-legal-foot',
  imports: [LegalLinks],
  template: `
    <footer>
      <nav [attr.aria-label]="t('legal.title')"><app-legal-links [apart]="apart()" /></nav>
    </footer>
  `,
  styles: `
    footer {
      margin-top: var(--space-14);
      padding-top: var(--space-3);
      border-top: var(--rule);
      font-size: var(--font-size-meta);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LegalFoot {
  /** See `LegalLinks`. */
  readonly apart = input(false);

  protected readonly t = inject(Texts).t;
}
