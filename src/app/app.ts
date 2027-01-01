import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ProblemTexts } from './core/i18n/problem-texts';
import { Texts } from './core/i18n/texts';
import { AppRestart } from './core/layout/app-restart';
import { NavigationFailure } from './core/layout/navigation-failure';
import { PageFocus } from './core/layout/page-focus';
import { ScrollReturn } from './core/layout/scroll-return';
import { Visits } from './core/layout/visits';
import { Session } from './core/session/session';
import { Theme } from './core/theme/theme';
import { Message } from './shared/message/message';

/** The pages, and what to show until the first one opens. */
@Component({
  selector: 'app-root',
  imports: [Message, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly started = signal(false);
  protected readonly t = inject(Texts).t;
  private readonly session = inject(Session);
  private readonly navigationFailure = inject(NavigationFailure);
  private readonly restart = inject(AppRestart);
  private readonly problemTexts = inject(ProblemTexts);

  protected readonly obstacle = computed(() => {
    const unreachable = this.session.restoreProblem();
    const problem = unreachable ?? this.navigationFailure.atStart();
    return (
      problem && {
        heading: this.t(unreachable ? 'app.unreachable' : 'app.notStarted'),
        text: this.problemTexts.describe(problem),
      }
    );
  });

  constructor() {
    // These follow the app from its first page on.
    inject(Theme);
    inject(PageFocus);
    inject(ScrollReturn);
    inject(Visits);
  }

  protected retry(): void {
    if (this.navigationFailure.atStart() === undefined) {
      void this.session.restore();
    } else {
      this.restart.here();
    }
  }
}
