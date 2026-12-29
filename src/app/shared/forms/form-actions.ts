import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Router } from '@angular/router';
import { isOutcomeUnknown } from '../../core/api/problem';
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
  /** Something is lost for good. */
  readonly destructive = input(false);
  /** Stays at the bottom of a phone. Short forms that fit on the screen do not need it. */
  readonly docked = input(true);
  /** Where a desktop user goes without saving. A phone has the arrow in the header for that. */
  readonly cancel = input<string>();
  /**
   * What to do when the answer got lost, where the first attempt may have worked and a second one would do
   * harm or mislead. The content of this element stands next to it.
   */
  readonly answerLost = input<string>();
  /** Why the server says no here to someone whose role allows the rest, where the general text would mislead. */
  readonly forbidden = input<string>();
  /** The person gives up their changes for the ones that someone else has saved. */
  readonly reload = output();

  protected readonly t = inject(Texts).t;
  protected readonly wide = inject(Viewport).wide;
  protected readonly visits = inject(Visits);
  protected readonly form = inject(SaveForm);
  private readonly problemTexts = inject(ProblemTexts);
  private readonly navigation = inject(Router).currentNavigation;

  /** The next page may still be on its way after a save. */
  protected readonly busy = computed(
    () => this.form.busy() || (this.form.saved() && this.navigation() !== null),
  );
  /** The form is saved, but the next page did not open. */
  protected readonly stranded = computed(() => this.form.saved() && this.navigation() === null);
  protected readonly stale = computed(() => this.form.problem()?.code === 'STALE_VERSION');
  protected readonly uncertain = computed(() => {
    const problem = this.form.problem();
    return problem && isOutcomeUnknown(problem) ? this.answerLost() : undefined;
  });
  protected readonly problem = computed(() => {
    const problem = this.form.problem();
    const forbidden = problem?.code === 'FORBIDDEN' ? this.forbidden() : undefined;
    return problem && (this.uncertain() ?? forbidden ?? this.problemTexts.describe(problem));
  });
}
