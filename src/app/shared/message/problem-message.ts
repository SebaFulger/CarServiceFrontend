import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Problem } from '../../core/api/problem';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { Message } from './message';

/** Stands in for data that could not be loaded. */
@Component({
  selector: 'app-problem-message',
  imports: [Message],
  template: `
    <app-message role="alert" [heading]="heading()" [text]="text()">
      <button class="button button-quiet" type="button" (click)="retry.emit()">
        {{ t('action.retry') }}
      </button>
    </app-message>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProblemMessage {
  readonly heading = input<string>();
  readonly problem = input.required<Problem>();
  readonly retry = output();

  protected readonly t = inject(Texts).t;
  private readonly problemTexts = inject(ProblemTexts);
  protected readonly text = computed(() => this.problemTexts.describe(this.problem()));
}
