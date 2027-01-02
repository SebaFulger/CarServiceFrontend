import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Attempt } from '../../core/api/attempt';
import { toProblem } from '../../core/api/problem';
import { ShopApi } from '../../core/api/shop-api';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { Notice } from '../notice/notice';
import { LegalLinks } from './legal-links';

/**
 * Asks an owner to accept the terms and the processing agreement for the shop, on every page until one of them does. It
 * keeps nobody from working (ADR 0031).
 */
@Component({
  selector: 'app-terms-bar',
  imports: [LegalLinks, Notice],
  template: `
    @if (version(); as version) {
      <section [attr.aria-label]="t('legal.barTitle')">
        <div>
          <strong>{{ t('legal.barTitle') }}</strong>
          <p>{{ t('legal.bar') }}</p>
          <app-legal-links [documents]="documents" />
        </div>
        <button
          class="button"
          type="button"
          [attr.aria-disabled]="accepting.busy() || null"
          (click)="accept(version)"
        >
          {{ accepting.busy() ? t('action.saving') : t('legal.acceptButton') }}
        </button>
        @if (mistake(); as mistake) {
          <app-notice>{{ mistake }}</app-notice>
        }
      </section>
    }
  `,
  styleUrl: './terms-bar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TermsBar {
  protected readonly t = inject(Texts).t;
  private readonly session = inject(Session);
  private readonly shopApi = inject(ShopApi);
  private readonly overlays = inject(Overlays);
  private readonly problemTexts = inject(ProblemTexts);

  protected readonly documents = ['TERMS', 'DATA_PROCESSING'] as const;
  /** The API says it only to owners. */
  protected readonly version = computed(() => this.session.user()?.termsToAccept);
  protected readonly accepting = new Attempt();
  /** Another text counts by now than the one that was accepted. */
  private readonly outdated = signal(false);
  protected readonly mistake = computed(() => {
    const problem = this.accepting.problem();
    return this.outdated()
      ? this.t('legal.changed')
      : problem && this.problemTexts.describe(problem);
  });

  protected async accept(version: string): Promise<void> {
    this.outdated.set(false);
    await this.accepting.run(async () => {
      let accepted = true;
      try {
        await firstValueFrom(this.shopApi.acceptTerms({ version }));
      } catch (error) {
        if (toProblem(error).code !== 'STALE_VERSION') {
          throw error;
        }
        accepted = false;
      }
      await this.session.reloadUser();
      this.outdated.set(!accepted);
      if (accepted) {
        await this.overlays.notify(this.t('legal.accepted'));
      }
    });
  }
}
