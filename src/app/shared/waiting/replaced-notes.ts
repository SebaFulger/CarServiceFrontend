import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ServiceRecordStatus } from '../../core/api/models';
import { OUTBOX, Replaced } from '../../core/device/outbox';
import { Formats } from '../../core/i18n/formats';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { STATUS_TEXTS } from '../../core/i18n/work-texts';
import { Notice } from '../notice/notice';

const FIELDS: Record<Replaced['field'], TextKey> = {
  description: 'work.done',
  mechanicId: 'work.who',
  mileageKm: 'work.mileage',
  serviceDate: 'work.date',
  status: 'work.status',
  warrantyNote: 'work.warranty',
};

/** What a colleague had written in the meantime and this phone has put its own text over. */
@Component({
  selector: 'app-replaced-notes',
  imports: [Notice],
  template: `
    @if (notes().length > 0) {
      <app-notice kind="info">
        <p>{{ t('outbox.replaced') }}</p>
        <dl class="numeric">
          @for (note of notes(); track note.field) {
            <div>
              <dt>{{ note.field }}</dt>
              <dd>{{ note.text }}</dd>
            </div>
          }
        </dl>
        <button class="button button-quiet" type="button" (click)="close()">
          {{ t('outbox.replacedSeen') }}
        </button>
      </app-notice>
    }
  `,
  styleUrl: './replaced-notes.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReplacedNotes {
  readonly recordId = input.required<string>();

  protected readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);
  private readonly outbox = inject(OUTBOX);

  protected readonly notes = computed(() =>
    (this.outbox?.replaced() ?? [])
      .filter(({ recordId }) => recordId === this.recordId())
      .map((note) => ({ field: this.t(FIELDS[note.field]), text: this.write(note) })),
  );

  protected close(): void {
    this.outbox?.closeReplaced(this.recordId());
  }

  private write({ field, text }: Replaced): string {
    switch (field) {
      case 'mileageKm':
        return this.formats.kilometres(Number(text));
      case 'serviceDate':
        return this.formats.longDay(text);
      case 'status':
        return this.t(STATUS_TEXTS[text as ServiceRecordStatus]);
      default:
        return text || this.t('outbox.replacedEmpty');
    }
  }
}
