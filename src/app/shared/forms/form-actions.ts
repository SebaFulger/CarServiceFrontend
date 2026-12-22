import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { ProblemCode } from '../../core/api/problem';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { Viewport } from '../../core/layout/viewport';
import { Visits } from '../../core/layout/visits';
import { Notice } from '../notice/notice';
import { SaveForm } from './save-form';

/** The end of a form: what went wrong, the button that sends it and the way out. */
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
  readonly busyLabel = input<string>();
  /** Stays at the bottom of a phone. Short forms that fit on the screen do not need it. */
  readonly docked = input(true);
  /** Where a desktop user goes without saving. A phone has the arrow in the header for that. */
  readonly cancel = input<string>();
  /** Texts for this form where the general one would not say what to do. */
  readonly problems = input<Partial<Record<ProblemCode, string>>>({});
  /** The person gives up their changes for the ones that someone else has saved. */
  readonly reload = output();

  protected readonly t = inject(Texts).t;
  protected readonly wide = inject(Viewport).wide;
  protected readonly visits = inject(Visits);
  protected readonly form = inject(SaveForm);
  private readonly problemTexts = inject(ProblemTexts);

  protected readonly stale = computed(() => this.form.problem()?.code === 'STALE_VERSION');
  protected readonly problem = computed(() => {
    const problem = this.form.problem();
    return problem && (this.problems()[problem.code] ?? this.problemTexts.describe(problem));
  });
}
