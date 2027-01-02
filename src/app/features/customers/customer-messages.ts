import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { loader } from '../../core/api/loader';
import { MessagesApi } from '../../core/api/messages-api';
import { Texts } from '../../core/i18n/texts';
import { onReturn } from '../../core/layout/on-return';
import { ProblemMessage } from '../../shared/message/problem-message';
import { MessageRows } from '../../shared/messages/message-rows';
import { WaitingFate } from '../../shared/messages/message-words';
import { ResultCount } from '../../shared/pager/result-count';

const FIRST = 5;
/** The most that the API gives at once. Two a week for a year. */
const MOST = 100;

/** What a customer was told, the newest first, and what became of it. */
@Component({
  selector: 'app-customer-messages',
  imports: [MessageRows, ProblemMessage, ResultCount],
  template: `
    <header>
      <h2>{{ t('messages.title') }}</h2>
      <app-result-count [results]="messages" noun="count.messages" />
    </header>
    @if (messages.problem(); as problem) {
      <app-problem-message [problem]="problem" (retry)="messages.reload()" />
    } @else if (messages.data(); as page) {
      @if (page.totalItems === 0) {
        <p class="none">{{ t('messages.empty') }}</p>
      } @else {
        <app-message-rows [messages]="page.items" [withVehicle]="true" [fate]="fate()" />
        @if (page.totalItems > page.items.length) {
          @if (isAll()) {
            <p class="none">{{ t('messages.newest') }}</p>
          } @else {
            <button class="link" type="button" (click)="showAll()">{{ t('messages.more') }}</button>
          }
        }
      }
    } @else {
      <div class="waiting" aria-hidden="true">
        <span class="skeleton"></span>
        <span class="skeleton"></span>
      </div>
    }
  `,
  styleUrl: './customer-messages.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerMessages {
  readonly customerId = input.required<string>();
  /** Of those that wait. */
  readonly fate = input.required<WaitingFate>();

  protected readonly t = inject(Texts).t;
  private readonly messagesApi = inject(MessagesApi);

  private readonly size = linkedSignal({ source: this.customerId, computation: () => FIRST });
  protected readonly isAll = computed(() => this.size() === MOST);
  protected readonly messages = loader(
    () => ({ customerId: this.customerId(), size: this.size() }),
    (query) => this.messagesApi.list(query),
    () => true,
  );

  constructor() {
    onReturn(() => {
      this.messages.reload();
    });
  }

  protected showAll(): void {
    this.size.set(MOST);
  }
}
