import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { ServiceRecord } from '../../core/api/models';
import { SentWork } from '../../core/device/outbox';
import { PAGE_MEMORY } from '../../core/device/page-memory';
import { Texts } from '../../core/i18n/texts';
import { pathOf } from '../../core/layout/path-of';
import { formatPlate } from '../plate/format-plate';
import { LineText } from '../work-lines/line-editor';

/** A form for a job as it was when the phone stopped the app. */
export interface KeptJob {
  /** The page with the form. */
  readonly address: string;
  /** Empty if no car was chosen yet. */
  readonly plate: string;
  /** The job as the person saw it, or what a colleague has written since would be replaced without a word. */
  readonly record?: ServiceRecord;
  /** What the form has sent and the queue has kept, although it was refused. */
  readonly sent?: SentWork;
  /** What was typed, by the names of the fields. */
  readonly typed: Readonly<Record<string, unknown>>;
  /** Left out if nobody has touched them. */
  readonly lines?: readonly LineText[];
}

/** Offers to go on with a job that was half typed when the phone stopped the app. */
@Component({
  selector: 'app-kept-job',
  imports: [RouterLink],
  template: `
    <div role="status">
      @if (job(); as job) {
        <p class="numeric">
          {{ job.text }}
          <a class="link" [routerLink]="job.address">{{ t('keptJob.goOn') }}</a>
          <button class="link" type="button" (click)="drop()">{{ t('keptJob.drop') }}</button>
        </p>
      }
    </div>
  `,
  styleUrl: '../attachments/unsent-files.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KeptJobNotice {
  protected readonly t = inject(Texts).t;
  private readonly memory = inject(PAGE_MEMORY);
  private readonly router = inject(Router);
  private readonly here = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(({ urlAfterRedirects }) => pathOf(urlAfterRedirects)),
    ),
    { initialValue: pathOf(this.router.url) },
  );

  protected readonly job = computed(() => {
    const job = this.memory?.left().job as KeptJob | undefined;
    if (job === undefined || job.address === this.here()) {
      return undefined;
    }
    const plate = formatPlate(job.plate);
    return {
      address: job.address,
      text: plate === '' ? this.t('keptJob.new') : this.t('keptJob.text', { plate }),
    };
  });

  protected drop(): void {
    this.memory?.forget('job');
    this.memory?.write('job');
  }
}
