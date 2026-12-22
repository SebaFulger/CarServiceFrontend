import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { ValidationErrors } from '@angular/forms';
import { FieldErrorCode } from '../../core/api/models';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';

export type FieldMessages = Partial<Record<FieldErrorCode, TextKey>>;

const MESSAGES: Record<FieldErrorCode, TextKey> = {
  REQUIRED: 'field.required',
  TOO_SHORT: 'field.tooShort',
  TOO_LONG: 'field.tooLong',
  INVALID_FORMAT: 'field.invalidFormat',
  INVALID_VALUE: 'field.invalidValue',
  OUT_OF_RANGE: 'field.outOfRange',
  TOO_MANY_DECIMALS: 'field.tooManyDecimals',
  IN_FUTURE: 'field.inFuture',
  TAKEN: 'field.taken',
  BREACHED_PASSWORD: 'field.breachedPassword',
  INCORRECT_PASSWORD: 'field.incorrectPassword',
};

let instances = 0;

/** A label, a control marked with `appControl`, and below it what is wrong or a hint. */
@Component({
  selector: 'app-field',
  templateUrl: './field.html',
  styleUrl: './field.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Field {
  readonly label = input.required<string>();
  readonly hint = input<string>();
  readonly optional = input(false);
  /** Texts for this field where the general one would not say what to do. */
  readonly messages = input<FieldMessages>({});

  readonly id = `field-${instances++}`;
  protected readonly errorId = `${this.id}-error`;
  protected readonly hintId = `${this.id}-hint`;
  /** Written by `FieldControl`, which decides when a mistake is worth showing. */
  readonly errors = signal<ValidationErrors | null>(null);

  protected readonly t = inject(Texts).t;
  private readonly count = inject(Texts).count;

  readonly error = computed(() => {
    const found = Object.entries(this.errors() ?? {}).at(0);
    if (found === undefined) {
      return undefined;
    }
    const [code, detail] = found as [FieldErrorCode, true | { limit: number }];
    const own = this.messages()[code];
    if (own === undefined && code === 'TOO_LONG' && detail !== true) {
      return this.t('field.tooLongFor', { limit: this.count('count.characters', detail.limit) });
    }
    // The API may be newer than this app and send a code without a text.
    return this.t(own ?? (MESSAGES as FieldMessages)[code] ?? 'field.invalidFormat');
  });

  /** What a screen reader says after the label. */
  readonly describedBy = computed(() => {
    const notes = [this.error() && this.errorId, this.hint() && this.hintId].filter(Boolean);
    return notes.join(' ') || null;
  });
}
