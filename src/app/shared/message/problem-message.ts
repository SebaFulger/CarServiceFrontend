import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Problem } from '../../core/api/problem';
import { Explained, ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { Message } from './message';

/** Stands in for data that could not be loaded. */
@Component({
  selector: 'app-problem-message',
  imports: [Message],
  template: `
    <app-message role="alert" [text]="text()">
      @if (retryable()) {
        <button class="button button-quiet" type="button" (click)="retry.emit()">
          {{ t('action.retry') }}
        </button>
      }
    </app-message>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProblemMessage {
  readonly problem = input.required<Problem>();
  readonly explained = input<Explained>({});
  readonly retry = output();

  protected readonly t = inject(Texts).t;
  private readonly problemTexts = inject(ProblemTexts);

  protected readonly text = computed(() =>
    this.problemTexts.describe(this.problem(), this.explained()),
  );
  /** What was deleted does not come back, and a missing permission does not appear. */
  protected readonly retryable = computed(
    () => !/NOT_FOUND$|^FORBIDDEN$/.test(this.problem().code),
  );
}
