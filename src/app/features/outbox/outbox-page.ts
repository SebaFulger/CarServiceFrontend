import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Attempt } from '../../core/api/attempt';
import { OUTBOX, Waiting } from '../../core/device/outbox';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Message } from '../../shared/message/message';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { Plate } from '../../shared/plate/plate';
import { OthersWaiting } from '../../shared/waiting/others-waiting';
import { WaitingEntry } from '../../shared/waiting/waiting-entry';

const KINDS: Record<Waiting['kind'], TextKey> = {
  new: 'outbox.new',
  change: 'outbox.change',
  photo: 'outbox.photo',
};

/** Everything that is saved on this phone and not on the server. What needs a person comes first. */
@Component({
  selector: 'app-outbox-page',
  imports: [Message, Notice, OthersWaiting, Page, Plate, RouterLink, WaitingEntry],
  templateUrl: './outbox-page.html',
  styleUrl: './outbox-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OutboxPage {
  protected readonly t = inject(Texts).t;
  protected readonly formats = inject(Formats);
  protected readonly problemTexts = inject(ProblemTexts);
  private readonly outbox = inject(OUTBOX);
  private readonly overlays = inject(Overlays);

  protected readonly back = {
    address: inject(Visits).lastAddressOf('/service-records'),
    name: this.t('work.title'),
  };
  protected readonly sending = new Attempt();
  protected readonly groups = computed(() => {
    const entries = this.outbox?.entries() ?? [];
    return [
      { heading: 'outbox.needsYou', entries: entries.filter(({ state }) => state === 'stopped') },
      { heading: 'outbox.goes', entries: entries.filter(({ state }) => state !== 'stopped') },
    ]
      .filter(({ entries }) => entries.length > 0)
      .map(({ heading, entries }) => ({
        heading: heading as TextKey,
        entries: entries.map((entry) => ({
          entry,
          kind: this.t(KINDS[entry.kind]),
          since: this.formats.moment(new Date(entry.since).toISOString()),
          address:
            entry.recordId === undefined
              ? `/vehicles/${entry.vehicle.id}`
              : `/service-records/${entry.recordId}`,
        })),
      }));
  });
  protected readonly goes = computed(() =>
    (this.outbox?.entries() ?? []).some(({ state }) => state === 'queued'),
  );

  protected async send(): Promise<void> {
    await this.sending.run(async () => {
      const everything = await this.outbox?.sendAll();
      await this.overlays.notify(
        this.t(everything === true ? 'outbox.allSent' : 'outbox.notAllSent'),
      );
    });
  }
}
