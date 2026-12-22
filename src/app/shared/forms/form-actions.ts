import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ProblemCode } from '../../core/api/problem';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Notice } from '../notice/notice';
import { SaveForm } from './save-form';

/** The end of a form: what went wrong, the button that sends it, and other ways out as content. */
@Component({
  selector: 'app-form-actions',
  imports: [Notice],
  templateUrl: './form-actions.html',
  styleUrl: './form-actions.css',
  host: { '[class.dock]': 'docked()', '[attr.data-toast-above]': 'docked() ? "" : null' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormActions {
  readonly label = input.required<string>();
  readonly busyLabel = input.required<string>();
  /** Stays at the bottom of a phone. Short forms that fit on the screen do not need it. */
  readonly docked = input(true);
  /** Texts for this form where the general one would not say what to do. */
  readonly problems = input<Partial<Record<ProblemCode, string>>>({});

  protected readonly form = inject(SaveForm);
  private readonly problemTexts = inject(ProblemTexts);

  protected readonly problem = computed(() => {
    const problem = this.form.problem();
    return problem && (this.problems()[problem.code] ?? this.problemTexts.describe(problem));
  });
}
