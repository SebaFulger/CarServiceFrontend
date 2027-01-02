import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { WorkLineInput } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { KIND_TEXTS } from '../../core/i18n/work-texts';

/**
 * Two people have changed the lines of one job. Putting them together could drop a part from a bill or count it
 * twice, so whoever holds the phone decides.
 */
@Component({
  selector: 'app-lines-question',
  template: `
    <p>{{ t('outbox.linesQuestion') }}</p>
    @for (side of sides(); track side.whose) {
      <section>
        <h3>{{ side.heading }}</h3>
        @if (side.lines.length > 0) {
          <ul class="numeric">
            @for (line of side.lines; track $index) {
              <li>
                <span>{{ line.text }}</span>
                @if (line.only) {
                  <strong>{{ t('outbox.onlyHere') }}</strong>
                }
                <span class="how">{{ line.how }}</span>
              </li>
            }
          </ul>
        } @else {
          <p class="none">{{ t('outbox.noLines') }}</p>
        }
        <button class="button button-quiet" type="button" (click)="chosen.emit(side.whose)">
          {{ side.choose }}
        </button>
      </section>
    }
  `,
  styleUrl: './lines-question.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinesQuestion {
  readonly mine = input.required<readonly WorkLineInput[]>();
  readonly theirs = input.required<readonly WorkLineInput[]>();
  readonly chosen = output<'mine' | 'theirs'>();

  protected readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);

  protected readonly sides = computed(() => [
    {
      whose: 'mine' as const,
      heading: this.t('outbox.linesMine'),
      choose: this.t('outbox.keepMine'),
      lines: this.describe(this.mine(), this.theirs()),
    },
    {
      whose: 'theirs' as const,
      heading: this.t('outbox.linesTheirs'),
      choose: this.t('outbox.keepTheirs'),
      lines: this.describe(this.theirs(), this.mine()),
    },
  ]);

  private describe(lines: readonly WorkLineInput[], others: readonly WorkLineInput[]) {
    const known = new Set(others.map(contentOf));
    return lines.map((line) => ({
      text: line.description,
      only: !known.has(contentOf(line)),
      how: `${this.t(KIND_TEXTS[line.kind])}, ${this.formats.quantity(line.quantity)} × ${this.formats.money(line.unitPrice)}`,
    }));
  }
}

function contentOf({ kind, description, quantity, unitPrice }: WorkLineInput): string {
  return JSON.stringify([kind, description, quantity, unitPrice]);
}
