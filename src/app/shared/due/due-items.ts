import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DueItem, NoticeKind } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { MessageWords } from '../messages/message-words';

/** The papers. Work is called what its usual job is called. */
const PAPERS: Partial<Record<NoticeKind, TextKey>> = {
  INSPECTION: 'vehicle.inspection',
  INSURANCE: 'vehicle.insurance',
  ROAD_TAX: 'vehicle.roadTax',
};

/** What a car needs soon, in the words for a phone call. */
@Component({
  selector: 'app-due-items',
  template: `
    <ul>
      @for (item of shown(); track $index) {
        <li>
          <strong>{{ item.name }}</strong>
          {{ ' ' }}<span [class.late]="item.isLate">{{ item.text }}</span>
          @if (item.told; as told) {
            <span class="told">{{ told }}</span>
          }
        </li>
      }
    </ul>
  `,
  styleUrl: './due-items.css',
  host: { class: 'numeric' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DueItems {
  readonly items = input.required<readonly DueItem[]>();

  private readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);
  private readonly words = inject(MessageWords);

  protected readonly shown = computed(() => {
    const today = this.formats.today();
    return this.items().map((item) => {
      const isLate = item.dueOn < today;
      const paper = PAPERS[item.kind];
      const told = item.told && this.words.told(item.told);
      return paper === undefined
        ? { name: item.jobTemplate?.name, text: this.workText(item), isLate, told }
        : { name: this.t(paper), text: this.paperText(item, isLate), isLate, told };
    });
  });

  private paperText({ dueOn }: DueItem, isLate: boolean): string {
    const day = this.formats.day(dueOn);
    return this.t(isLate ? 'vehicle.expired' : 'vehicle.validUntil', { day });
  }

  /** The day of an estimate is nothing to promise a customer. */
  private workText({ dueOn, dueKm, estimated }: DueItem): string {
    const day = this.formats.day(dueOn);
    if (dueKm === undefined) {
      return this.t('upcoming.byDay', { day });
    }
    const mileage = this.formats.kilometres(dueKm);
    return this.t(estimated ? 'due.byMileage' : 'upcoming.both', { mileage, day });
  }
}
