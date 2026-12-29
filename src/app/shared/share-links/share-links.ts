import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { copyOutline, linkOutline, shareSocialOutline } from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';
import { Attempt } from '../../core/api/attempt';
import { DocumentsApi } from '../../core/api/documents-api';
import { listLoader } from '../../core/api/loader';
import { ServiceRecordStatus, ShareLink } from '../../core/api/models';
import { isOutcomeUnknown } from '../../core/api/problem';
import { ShareLinksApi } from '../../core/api/share-links-api';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { Download } from '../download/download';
import { ProblemMessage } from '../message/problem-message';
import { Notice } from '../notice/notice';

/** One job of the vehicle, where only that is meant for the customer. */
export interface SharedWork {
  readonly id: string;
  readonly serviceDate: string;
  readonly status: ServiceRecordStatus;
}

const DAYS = [7, 30, 90];
const USUAL_DAYS = 30;

/**
 * What a customer can be given: the history of a vehicle, or one job, as a PDF or behind a link. The address
 * of a link is known only right after it is made. It is kept here in memory, until the page is left.
 */
@Component({
  selector: 'app-share-links',
  imports: [Download, IonIcon, Notice, ProblemMessage, RouterLink],
  templateUrl: './share-links.html',
  styleUrl: './share-links.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShareLinks {
  readonly vehicleId = input.required<string>();
  /** As people write it, such as CJ 12 STF. */
  readonly plate = input.required<string>();
  readonly work = input<SharedWork>();

  protected readonly session = inject(Session);
  protected readonly formats = inject(Formats);
  protected readonly problemTexts = inject(ProblemTexts);
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  protected readonly count = this.texts.count;
  private readonly documentsApi = inject(DocumentsApi);
  private readonly linksApi = inject(ShareLinksApi);
  private readonly overlays = inject(Overlays);

  protected readonly periods = DAYS;
  protected readonly days = signal(USUAL_DAYS);
  protected readonly canSend = 'share' in navigator;
  protected readonly making = new Attempt();
  protected readonly stopping = new Attempt();
  protected readonly made = signal<{ id: string; url: string } | undefined>(undefined);
  /** What became of copying or sending. */
  protected readonly said = signal('');

  protected readonly all = listLoader(
    () => (this.session.canEdit() ? this.vehicleId() : undefined),
    (vehicleId) => this.linksApi.allOf(vehicleId),
  );
  protected readonly links = computed(() => {
    const work = this.work()?.id;
    const links = this.all.data()?.items;
    return work === undefined
      ? links
      : links?.filter(({ serviceRecordId }) => serviceRecordId === work);
  });
  /** A link shows finished work only, so until then the customer would find an empty page. */
  protected readonly unfinished = computed(() => {
    const status = this.work()?.status;
    return status === 'DRAFT' || status === 'IN_PROGRESS';
  });
  protected readonly makingProblem = computed(() => {
    const problem = this.making.problem();
    return problem && isOutcomeUnknown(problem)
      ? this.t('share.maybeMade')
      : problem && this.problemTexts.describe(problem);
  });

  protected readonly fileName = computed(() => {
    const work = this.work();
    const plate = this.plate().replace(/ /g, '');
    return work === undefined
      ? this.t('share.historyFile', { plate })
      : this.t('share.workFile', { plate, day: work.serviceDate });
  });
  protected readonly file = () => {
    const work = this.work();
    return work === undefined
      ? this.documentsApi.vehicleReport(this.vehicleId())
      : this.documentsApi.serviceRecordReport(work.id);
  };

  constructor() {
    addIcons({ copyOutline, linkOutline, shareSocialOutline });
  }

  protected async make(): Promise<void> {
    this.said.set('');
    this.made.set(undefined);
    await this.making.run(async () => {
      const { link, url } = await firstValueFrom(
        this.linksApi.create({
          vehicleId: this.vehicleId(),
          serviceRecordId: this.work()?.id,
          expiresInDays: this.days(),
        }),
      );
      this.made.set({ id: link.id, url });
      this.said.set(this.t('share.made'));
    });
    // Also after a failure, because the link may be there although its address never arrived.
    this.all.reload();
  }

  protected async copy(url: string, box: HTMLInputElement): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      this.said.set(this.t('share.copied'));
    } catch {
      // Not every browser allows it. Whatever is selected can be copied by hand.
      box.focus();
      box.select();
      this.said.set(this.t('share.copyByHand'));
    }
  }

  protected async send(url: string): Promise<void> {
    const plate = this.plate();
    try {
      await navigator.share({
        title: this.t(this.work() === undefined ? 'share.historyTitle' : 'share.workTitle', {
          plate,
        }),
        url,
      });
      this.said.set('');
    } catch (error) {
      const closed = error instanceof DOMException && error.name === 'AbortError';
      this.said.set(closed ? '' : this.t('share.notSent'));
    }
  }

  protected async stop(link: ShareLink): Promise<void> {
    const confirmed = await this.overlays.confirm({
      title: this.t('share.stopTitle'),
      text: this.t('share.stopText'),
      confirm: this.t('share.stop'),
      destructive: true,
    });
    if (confirmed) {
      await this.stopping.run(async () => {
        await firstValueFrom(this.linksApi.delete(link.id));
        if (this.made()?.id === link.id) {
          this.made.set(undefined);
          this.said.set('');
        }
        await this.overlays.notify(this.t('share.stopped'));
      });
      this.all.reload();
    }
  }
}
