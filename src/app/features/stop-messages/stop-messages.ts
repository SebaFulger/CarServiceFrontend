import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { from, switchMap } from 'rxjs';
import { Attempt } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { MessagesApi } from '../../core/api/messages-api';
import { isOutcomeUnknown } from '../../core/api/problem';
import { Language } from '../../core/i18n/language';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { keepFromSearch } from '../../core/layout/keep-from-search';
import { PageHeading } from '../../core/layout/page-heading';
import { EmailLink } from '../../core/session/email-link';
import { LanguageSwitch } from '../../shared/language-switch/language-switch';
import { LegalFoot } from '../../shared/legal/legal-foot';
import { Message } from '../../shared/message/message';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';

/**
 * Where a customer stops the messages of a shop. They have never heard of us, so there is one question, one button and
 * one answer. Opening the page changes nothing, because mail scanners open links too (ADR 0024).
 */
@Component({
  selector: 'app-stop-messages',
  imports: [LanguageSwitch, LegalFoot, Message, Notice, PageHeading, ProblemMessage],
  templateUrl: './stop-messages.html',
  styleUrl: './stop-messages.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StopMessages {
  protected readonly t = inject(Texts).t;
  protected readonly link = inject(EmailLink);
  private readonly language = inject(Language);
  private readonly messagesApi = inject(MessagesApi);
  private readonly problemTexts = inject(ProblemTexts);

  /** Another link may be opened in the same tab, which does not load the page again. */
  protected readonly shop = loader(
    () => (this.link.state() === 'ready' ? this.link.count() : undefined),
    () =>
      from(this.link.send((token) => this.messagesApi.lookUp(token))).pipe(
        switchMap(async (shop) => {
          // The message was in this language. If its texts do not arrive, the page is still of use in the other one.
          await this.language.show(shop.language).catch(() => undefined);
          return shop;
        }),
      ),
  );
  /** The link with which it was done here. */
  private readonly stoppedWith = signal<number | undefined>(undefined);
  protected readonly stopped = computed(
    () => this.shop.data()?.stopped === true || this.stoppedWith() === this.link.count(),
  );
  protected readonly stopping = new Attempt({ endsWithPage: true });
  protected readonly problem = computed(() => {
    const problem = this.stopping.problem();
    if (problem === undefined) {
      return undefined;
    }
    return isOutcomeUnknown(problem) ? this.t('stop.maybe') : this.problemTexts.describe(problem);
  });

  constructor() {
    this.link.open();
    keepFromSearch();
  }

  /** A number that is broken over two lines is hard to dial. */
  protected inOnePiece(phone: string): string {
    return phone.replaceAll(' ', '\u00a0');
  }

  protected async stop(): Promise<void> {
    const link = this.link.count();
    await this.stopping.run(async () => {
      await this.link.send((token) => this.messagesApi.stop(token));
      this.stoppedWith.set(link);
    });
  }
}
