import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { ServiceRecordStatus } from '../../core/api/models';
import { PAGE_MEMORY } from '../../core/device/page-memory';
import { Formats } from '../../core/i18n/formats';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { KIND_TEXTS, STATUS_TEXTS } from '../../core/i18n/work-texts';
import { aboutOf, KeptJob } from './kept-job';

/** What was typed into a form that cannot be opened any more, because its job was deleted or invoiced meanwhile. */
@Component({
  selector: 'app-kept-job-text',
  template: `
    <p>{{ about() }}</p>
    @if (text(); as text) {
      <p #box class="text numeric">{{ text }}</p>
    }
    <div class="ways">
      @if (text(); as text) {
        <button class="button" type="button" (click)="copy(text)">{{ t('outbox.copy') }}</button>
      }
      <button class="button button-quiet" type="button" (click)="drop()">
        {{ t('keptJob.drop') }}
      </button>
    </div>
    <p class="said" role="status">{{ said() }}</p>
  `,
  styleUrl: './kept-job-text.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KeptJobText {
  readonly job = input.required<KeptJob>();

  protected readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);
  private readonly memory = inject(PAGE_MEMORY);
  private readonly box = viewChild<ElementRef<HTMLElement>>('box');

  protected readonly about = computed(() => aboutOf(this.job(), this.t));
  protected readonly text = computed(() => {
    const { typed, lines = [] } = this.job();
    const field = (label: TextKey, name: string, write = (value: string) => value) => {
      const value = typed[name];
      return typeof value === 'string' && value.trim() !== ''
        ? [`${this.t(label)}: ${write(value)}`]
        : [];
    };
    return [
      ...field('work.date', 'serviceDate', (day) => this.formats.longDay(day)),
      ...field('work.mileage', 'mileageKm'),
      ...field('mileage.reason', 'mileageOverrideReason'),
      ...field('work.status', 'status', (status) =>
        this.t(STATUS_TEXTS[status as ServiceRecordStatus]),
      ),
      ...field('work.done', 'description'),
      ...field('work.warranty', 'warrantyNote'),
      ...lines.map(({ kind, description, quantity, unitPrice }) =>
        [`${this.t(KIND_TEXTS[kind])}: ${description}`, `${quantity} × ${unitPrice}`].join(', '),
      ),
    ].join('\n');
  });
  protected readonly said = signal('');

  protected async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.said.set(this.t('outbox.copied'));
    } catch {
      // Whatever is selected can be copied by hand.
      const box = this.box()?.nativeElement;
      if (box !== undefined) {
        getSelection()?.selectAllChildren(box);
      }
    }
  }

  protected drop(): void {
    this.memory?.forget('job');
    this.memory?.write('job');
  }
}
