import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';
import { Attempt } from '../../core/api/attempt';
import { JobTemplatesApi } from '../../core/api/job-templates-api';
import { listLoader } from '../../core/api/loader';
import { CreateJobTemplateRequest, JobTemplate, JobTemplateQuery } from '../../core/api/models';
import { toProblem } from '../../core/api/problem';
import { Intervals } from '../../core/i18n/intervals';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { PAGE_SIZE, pageIndex } from '../../core/layout/list-address';
import { Viewport } from '../../core/layout/viewport';
import { Overlays } from '../../core/overlays/overlays';
import { Message } from '../../shared/message/message';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { Pager } from '../../shared/pager/pager';
import { ResultCount } from '../../shared/pager/result-count';
import { usualJobs } from './usual-jobs';

/** The jobs that fill in a new work order. A shop without any can start from the ones that everyone does. */
@Component({
  selector: 'app-job-template-list',
  imports: [IonIcon, Message, Notice, Page, Pager, ProblemMessage, ResultCount, RouterLink],
  templateUrl: './job-template-list.html',
  styleUrl: './job-template-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JobTemplateList {
  /** Bound to the address. */
  readonly page = input<string>();

  protected readonly problemTexts = inject(ProblemTexts);
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  protected readonly count = this.texts.count;
  protected readonly intervals = inject(Intervals);
  private readonly templatesApi = inject(JobTemplatesApi);
  private readonly overlays = inject(Overlays);
  private readonly wide = inject(Viewport).wide;

  protected readonly skeletonRows = Array.from({ length: 6 }, (_row, index) => index);
  protected readonly templates = listLoader(
    (): JobTemplateQuery => ({ page: pageIndex(this.page()), size: PAGE_SIZE }),
    (query) => this.templatesApi.list(query),
  );
  protected readonly usual = computed(() => usualJobs(this.t));
  protected readonly adding = new Attempt();
  /** The usual jobs that an attempt which broke off has not added. */
  protected readonly rest = signal<readonly CreateJobTemplateRequest[]>([]);

  /** Phones have no room for this page in the menu, so there it opens from the account page. */
  protected readonly back = computed(() =>
    this.wide() ? undefined : { address: '/account', name: this.t('account.title') },
  );

  constructor() {
    addIcons({ addOutline });
  }

  protected linesOf({ lines }: JobTemplate): string {
    return lines.length === 0
      ? this.t('templates.noLines')
      : lines.map(({ description }) => description).join(', ');
  }

  /** One after the other. What has been added stays, so the next attempt goes on from there. */
  protected async addUsual(jobs: readonly CreateJobTemplateRequest[]): Promise<void> {
    await this.adding.run(async () => {
      this.rest.set(jobs);
      try {
        for (const job of jobs) {
          await this.addOnce(job);
          this.rest.update((rest) => rest.slice(1));
        }
      } finally {
        this.templates.reload();
      }
      const added = this.count('count.templates', this.usual().length);
      void this.overlays.notify(this.t('templates.added', { jobs: added }));
    });
  }

  /** The answer to an earlier attempt may have got lost, and then it is there already. */
  private async addOnce(job: CreateJobTemplateRequest): Promise<void> {
    try {
      await firstValueFrom(this.templatesApi.create(job));
    } catch (error) {
      if (toProblem(error).code !== 'TEMPLATE_NAME_TAKEN') {
        throw error;
      }
    }
  }
}
